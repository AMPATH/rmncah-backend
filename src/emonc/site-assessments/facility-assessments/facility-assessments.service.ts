
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';

import { Facility } from '../../../facilities/entities/facility.entity.js';
import { AssessmentTemplate } from '../templates/entities/assessment-template.entity.js';
import { FacilityAssessmentStatus } from './enums/facility-assessment.enum.js';
import { FacilityAssessment } from './entities/facility-assessment.entity/facility-assessment.entity.js';
import { ScoringService } from '../scoring/scoring.service.js';

@Injectable()
export class FacilityAssessmentsService {
  constructor(
    @InjectRepository(FacilityAssessment)
    private readonly assessmentRepository: Repository<FacilityAssessment>,

    @InjectRepository(Facility)
    private readonly facilityRepository: Repository<Facility>,

    @InjectRepository(AssessmentTemplate)
    private readonly templateRepository: Repository<AssessmentTemplate>,

    private readonly scoringService: ScoringService,

    private readonly dataSource: DataSource,
  ) {}

  async createDraft(facilityId: string): Promise<FacilityAssessment> {
    const facility = await this.facilityRepository.findOne({
      where: { id: facilityId },
    });

    if (!facility) {
      throw new NotFoundException('Facility not found.');
    }

    const template = await this.templateRepository.findOne({
      where: {
        code: 'EMONC_MENTORSHIP_ASSESSMENT',
        isActive: true,
      },
    });

    if (!template) {
      throw new NotFoundException(
        'The active EmONC mentorship assessment template was not found.',
      );
    }

    const assessment = this.assessmentRepository.create({
      facilityId: facility.id,
      templateId: template.id,
      status: FacilityAssessmentStatus.DRAFT,
      startedAt: new Date(),
    });

    return this.assessmentRepository.save(assessment);
  }

  async findOne(id: string): Promise<FacilityAssessment> {
    const assessment = await this.assessmentRepository.findOne({
      where: { id },
      relations: {
        facility: true,
        template: {
          sections: {
            questions: true,
          },
        },
      },
      order: {
        template: {
          sections: {
            order: 'ASC',
            questions: {
              order: 'ASC',
            },
          },
        },
      },
    });

    if (!assessment) {
      throw new NotFoundException('Facility assessment not found.');
    }

    return assessment;
  }

  async findByFacility(
    facilityId: string,
  ): Promise<FacilityAssessment[]> {
    const facility = await this.facilityRepository.findOne({
      where: { id: facilityId },
    });

    if (!facility) {
      throw new NotFoundException('Facility not found.');
    }

    return this.assessmentRepository.find({
      where: { facilityId },
      relations: {
        template: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }

  async submitAssessment(id: string) {
    const assessment = await this.assessmentRepository.findOne({
      where: { id },
    });

    if (!assessment) {
      throw new NotFoundException('Facility assessment not found.');
    }

    if (assessment.status !== FacilityAssessmentStatus.DRAFT) {
      throw new ForbiddenException(
        'Only draft assessments can be submitted.',
      );
    }

    const score =
      await this.scoringService.calculateOverallScore(id);

    if (!score.isComplete) {
      throw new BadRequestException({
        message:
          'Assessment cannot be submitted because required questions are incomplete or invalid.',
        incompleteSections: score.sections
          .filter((section) => !section.isComplete)
          .map((section) => ({
            sectionId: section.sectionId,
            sectionTitle: section.sectionTitle,
            unansweredRequiredQuestions:
              section.unansweredRequiredQuestions,
            validationErrors: section.validationErrors,
          })),
      });
    }

    assessment.overallScore = score.percentage;
    assessment.status = FacilityAssessmentStatus.SUBMITTED;
    assessment.submittedAt = new Date();

    const savedAssessment = await this.dataSource.transaction(
      async (manager) =>
        manager.getRepository(FacilityAssessment).save(assessment),
    );

    return {
      assessment: savedAssessment,
      score,
    };
  }
}
