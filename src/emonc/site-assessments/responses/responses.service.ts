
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
import { FacilityAssessmentsService } from '../facility-assessments/facility-assessments.service.js';

@Injectable()
export class ResponsesService {
  constructor(
    private readonly dataSource: DataSource,

    private readonly scoringService: ScoringService,

    private readonly findingsService: FindingsService,

    private readonly facilityAssessmentsService: FacilityAssessmentsService,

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
    userId: string,
    organizationAssignmentId: string,
  ) {
    const assessment = await this.assessmentRepository.findOne({
      where: { id: facilityAssessmentId },
    });

    if (!assessment) {
      throw new NotFoundException('Facility assessment not found.');
    }

    await this.facilityAssessmentsService.assertMentorFacilityAccess(
      userId,
      organizationAssignmentId,
      assessment.facilityId,
    );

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

    // An explicitly empty array means clear this section.
    // A missing or invalid responses property must never trigger deletion.
    if (!Array.isArray(dto.responses)) {
      throw new BadRequestException(
        'Responses must be provided as an array.',
      );
    }

    const submittedResponses = dto.responses;

    const questionIds = submittedResponses.map(
      (response) => response.questionId,
    );

    if (new Set(questionIds).size !== questionIds.length) {
      throw new BadRequestException(
        'Duplicate question IDs are not allowed in the same submission.',
      );
    }

    // Load every answerable question in this section. This defines the
    // exact scope in which omitted responses may be deleted.
    const sectionQuestions = await this.questionRepository.find({
      where: {
        sectionId: section.id,
        isAnswerable: true,
      },
      select: {
        id: true,
      },
    });

    const sectionQuestionIds = new Set(
      sectionQuestions.map((question) => question.id),
    );

    if (questionIds.some((questionId) => !sectionQuestionIds.has(questionId))) {
      throw new BadRequestException(
        'One or more questions are invalid, not answerable, or do not belong to this section.',
      );
    }

    const submittedQuestionIds = new Set(questionIds);
    const omittedQuestionIds = [...sectionQuestionIds].filter(
      (questionId) => !submittedQuestionIds.has(questionId),
    );

    // Save all submitted responses in one transaction.
    const savedResponses = await this.dataSource.transaction(
      async (manager) => {
        const repository = manager.getRepository(AssessmentResponse);

        const saved: AssessmentResponse[] = [];

        // Delete only omitted answers belonging to this assessment section.
        if (omittedQuestionIds.length > 0) {
          await repository.delete({
            facilityAssessmentId,
            questionId: In(omittedQuestionIds),
          });
        }

        for (const response of submittedResponses) {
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

    // Recalculate the score after the transaction commits.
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
    userId: string,
    organizationAssignmentId: string,
  ): Promise<AssessmentResponse[]> {
    const assessment = await this.assessmentRepository.findOne({
      where: { id: facilityAssessmentId },
    });

    if (!assessment) {
      throw new NotFoundException('Facility assessment not found.');
    }

    await this.facilityAssessmentsService.assertMentorFacilityAccess(
      userId,
      organizationAssignmentId,
      assessment.facilityId,
    );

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
