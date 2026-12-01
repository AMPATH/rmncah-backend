
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, In } from 'typeorm';

import { SaveSectionResponsesDto } from './dto/save-section-responses.dto.js';

import { AssessmentSection } from '../templates/entities/assessment-section.entity.js';
import { AssessmentQuestion } from '../templates/entities/assessment-question.entity.js';
import { AssessmentResponse } from './entities/assessment-response.entity.js';
import { FacilityAssessment } from '../facility-assessments/entities/facility-assessment.entity/facility-assessment.entity.js';
import { ScoringService } from '../scoring/scoring.service.js';
import { FindingsService } from '../findings/findings.service.js';

@Injectable()
export class ResponsesService {
  constructor(
    private readonly dataSource: DataSource,

    private readonly scoringService: ScoringService,

      private readonly findingsService: FindingsService,

    @InjectRepository(AssessmentResponse)
    private readonly responseRepository: Repository<AssessmentResponse>,

    @InjectRepository(FacilityAssessment)
    private readonly assessmentRepository: Repository<FacilityAssessment>,

    @InjectRepository(AssessmentSection)
    private readonly sectionRepository: Repository<AssessmentSection>,

    @InjectRepository(AssessmentQuestion)
    private readonly questionRepository: Repository<AssessmentQuestion>,
  ) {}

  async saveSectionResponses(
    facilityAssessmentId: string,
    dto: SaveSectionResponsesDto,
  ) {
    const assessment = await this.assessmentRepository.findOne({
      where: { id: facilityAssessmentId },
    });

    if (!assessment) {
      throw new NotFoundException('Facility assessment not found.');
    }

    if (assessment.status !== 'DRAFT') {
      throw new ForbiddenException(
        'Responses can only be saved while the assessment is in draft status.',
      );
    }

    const section = await this.sectionRepository.findOne({
      where: {
        id: dto.sectionId,
        templateId: assessment.templateId,
        isActive: true,
      },
    });

    if (!section) {
      throw new NotFoundException(
        'Assessment section not found or does not belong to this assessment template.',
      );
    }

    if (!dto.responses?.length) {
      throw new BadRequestException(
        'At least one response must be submitted.',
      );
    }

    const questionIds = dto.responses.map(
      (response) => response.questionId,
    );

    if (new Set(questionIds).size !== questionIds.length) {
      throw new BadRequestException(
        'Duplicate question IDs are not allowed in the same submission.',
      );
    }

    const questions = await this.questionRepository.find({
      where: {
        id: In(questionIds),
        sectionId: section.id,
        isAnswerable: true,
      },
    });

    if (questions.length !== questionIds.length) {
      throw new BadRequestException(
        'One or more questions are invalid, not answerable, or do not belong to this section.',
      );
    }

    // Save all submitted responses in one transaction.
    const savedResponses = await this.dataSource.transaction(
      async (manager) => {
        const repository = manager.getRepository(AssessmentResponse);

        const saved: AssessmentResponse[] = [];

        for (const response of dto.responses) {
          const existing = await repository.findOne({
            where: {
              facilityAssessmentId,
              questionId: response.questionId,
            },
          });

          if (existing) {
            existing.answer = response.answer;
            saved.push(await repository.save(existing));
          } else {
            const newResponse = repository.create({
              facilityAssessmentId,
              questionId: response.questionId,
              answer: response.answer,
            });

            saved.push(await repository.save(newResponse));
          }
        }

        return saved;
      },
    );

    // Calculate the score after the transaction commits.
    // Calculate the section score after saving responses.
const score = await this.scoringService.calculateSectionScore(
  facilityAssessmentId,
  section.id,
);

// Refresh automatic findings for the section.
const findings =
  await this.findingsService.generateAutomaticFindings(
    facilityAssessmentId,
    section.id,
  );

return {
  responses: savedResponses,
  score,
  findings,
};
  }

  async findSectionResponses(
    facilityAssessmentId: string,
    sectionId: string,
  ): Promise<AssessmentResponse[]> {
    const assessment = await this.assessmentRepository.findOne({
      where: { id: facilityAssessmentId },
    });

    if (!assessment) {
      throw new NotFoundException('Facility assessment not found.');
    }

    const section = await this.sectionRepository.findOne({
      where: {
        id: sectionId,
        templateId: assessment.templateId,
      },
    });

    if (!section) {
      throw new NotFoundException(
        'Assessment section not found for this assessment.',
      );
    }

    return this.responseRepository.find({
      where: {
        facilityAssessmentId,
        question: {
          sectionId,
        },
      },
      relations: {
        question: true,
      },
      order: {
        createdAt: 'ASC',
      },
    });
  }
}
