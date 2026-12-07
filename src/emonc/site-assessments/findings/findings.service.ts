
import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import {
  Finding,
} from './entities/finding.entity.js';

import { CreateFindingDto } from './dto/create-finding.dto.js';
import { UpdateFindingDto } from './dto/update-finding.dto.js';

import { FacilityAssessment } from '../facility-assessments/entities/facility-assessment.entity/facility-assessment.entity.js';
import { AssessmentSection } from '../templates/entities/assessment-section.entity.js';
import { AssessmentQuestion } from '../templates/entities/assessment-question.entity.js';
import { AssessmentResponse } from '../responses/entities/assessment-response.entity.js';
import { AssessmentQuestionType } from '../templates/enums/assessment-question.enum.js';
import { FindingSource, FindingStatus } from './enums/findings.enum.js';

import { AuditService } from '../../../shared/audit/audit.service.js';
import { AuditAction } from '../../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../../shared/audit/enums/audit-module.enum.js';

interface ScoredPart {
  key: string;
  label?: string;
  isScored?: boolean;
}

@Injectable()
export class FindingsService {
  constructor(
    private readonly dataSource: DataSource,

    @InjectRepository(Finding)
    private readonly findingRepository: Repository<Finding>,

    @InjectRepository(FacilityAssessment)
    private readonly assessmentRepository: Repository<FacilityAssessment>,

    @InjectRepository(AssessmentSection)
    private readonly sectionRepository: Repository<AssessmentSection>,

    @InjectRepository(AssessmentQuestion)
    private readonly questionRepository: Repository<AssessmentQuestion>,

    @InjectRepository(AssessmentResponse)
    private readonly responseRepository: Repository<AssessmentResponse>,

    private readonly audit: AuditService,
  ) {}

  // Normalize YES/NO answers.
  private normalizeYesNo(value: unknown): boolean | null {
    if (typeof value === 'boolean') {
      return value;
    }

    if (typeof value === 'string') {
      const normalized = value.trim().toUpperCase();

      if (normalized === 'YES') return true;
      if (normalized === 'NO') return false;
    }

    return null;
  }

  // Extract the main answer from YES_NO_WITH_DETAILS responses.
  private getMainAnswer(answer: unknown): unknown {
    if (
      answer !== null &&
      typeof answer === 'object' &&
      !Array.isArray(answer)
    ) {
      const value = answer as Record<string, unknown>;

      return value['value'] ?? value['answer'] ?? null;
    }

    return answer;
  }

  // Create or refresh automatic findings for one section.
  async generateAutomaticFindings(
    facilityAssessmentId: string,
    sectionId: string,
  ): Promise<Finding[]> {
    const assessment = await this.assessmentRepository.findOne({
      where: { id: facilityAssessmentId },
    });

    if (!assessment) {
      throw new NotFoundException('Facility assessment not found');
    }

    if (assessment.status !== 'DRAFT') {
      throw new BadRequestException(
        'Automatic findings can only be generated while the assessment is in draft status.',
      );
    }

    const section = await this.sectionRepository.findOne({
      where: {
        id: sectionId,
        templateId: assessment.templateId,
        isActive: true,
      },
    });

    if (!section) {
      throw new NotFoundException(
        'Assessment section not found for this assessment.',
      );
    }

    const responses = await this.responseRepository.find({
      where: {
        facilityAssessmentId,
        question: {
          sectionId,
          isAnswerable: true,
        },
      },
      relations: {
        question: true,
      },
    });

    const automaticFindings: Finding[] = [];

    for (const response of responses) {
      const question = response.question;
      const answer = response.answer;

      if (answer === null || answer === undefined) {
        continue;
      }

      const configuration = question.configuration ?? {};
      const rawParts = configuration['parts'];

      // Handle composite questions using their scored parts.
      if (Array.isArray(rawParts) && rawParts.length > 0) {
        const parts = rawParts as ScoredPart[];

        const failedParts: string[] = [];

        for (const part of parts) {
          if (
            !part.isScored ||
            !part.key ||
            answer === null ||
            typeof answer !== 'object' ||
            Array.isArray(answer)
          ) {
            continue;
          }

          const answerObject = answer as Record<string, unknown>;
          const partAnswer = this.normalizeYesNo(
            answerObject[part.key],
          );

          if (partAnswer === false) {
            failedParts.push(part.label ?? part.key);
          }
        }

        if (failedParts.length > 0) {
          automaticFindings.push(
            this.findingRepository.create({
              facilityAssessmentId,
              sectionId,
              questionId: question.id,
              title: `${question.code}: ${failedParts.join(', ')}`,
              description:
                `${question.question}\n\n` +
                `Identified gaps: ${failedParts.join(', ')}.\n` +
                `These components were answered NO.`,
              source: FindingSource.AUTOMATIC,
              status: FindingStatus.OPEN,
            }),
          );
        }

        continue;
      }

      // Handle simple YES/NO questions.
      if (
        question.type === AssessmentQuestionType.YES_NO ||
        question.type === AssessmentQuestionType.YES_NO_WITH_DETAILS
      ) {
        const mainAnswer = this.getMainAnswer(answer);
        const normalizedAnswer = this.normalizeYesNo(mainAnswer);

        if (normalizedAnswer === false) {
          automaticFindings.push(
            this.findingRepository.create({
              facilityAssessmentId,
              sectionId,
              questionId: question.id,
              title: `${question.code}: Gap identified`,
              description:
                `${question.question}\n\n` +
                'The assessment response was NO.',
              source: FindingSource.AUTOMATIC,
              status: FindingStatus.OPEN,
            }),
          );
        }
      }
    }

    // Replace only automatic findings for this section.
    // Manual findings are preserved.
    const result = await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Finding);

      const deleted = await repository.delete({
        facilityAssessmentId,
        sectionId,
        source: FindingSource.AUTOMATIC,
      });

      const saved =
        automaticFindings.length === 0
          ? []
          : await repository.save(automaticFindings);

      return { saved, previousCount: deleted.affected ?? 0 };
    });

    // This runs on every response save, so log only when the count changes.
    if (result.previousCount !== result.saved.length) {
      await this.audit.recordSafe({
        module: AuditModule.EMONC,
        action: AuditAction.UPDATED,
        actorUserId: null,
        entityType: 'FINDING_SET',
        entityId: sectionId,
        description: 'Automatic findings regenerated',
        beforeValues: { automaticFindings: result.previousCount },
        afterValues: {
          facilityAssessmentId,
          sectionId,
          automaticFindings: result.saved.length,
        },
      });
    }

    return result.saved;
  }

  // Create a manual finding.
  async create(
    dto: CreateFindingDto,
    actorUserId?: string | null,
  ): Promise<Finding> {
    const assessment = await this.assessmentRepository.findOne({
      where: { id: dto.facilityAssessmentId },
    });

    if (!assessment) {
      throw new NotFoundException('Facility assessment not found');
    }

    if (
      assessment.status !== 'DRAFT' &&
      assessment.status !== 'SUBMITTED' &&
      assessment.status !== 'COMPLETED'
    ) {
      throw new BadRequestException(
        'Findings cannot be created for this assessment',
      );
    }

    if (dto.sectionId) {
      const section = await this.sectionRepository.findOne({
        where: {
          id: dto.sectionId,
          templateId: assessment.templateId,
        },
      });

      if (!section) {
        throw new BadRequestException(
          'Section does not belong to this assessment template',
        );
      }
    }

    if (dto.questionId) {
      const question = await this.questionRepository.findOne({
        where: { id: dto.questionId },
        relations: {
          section: true,
        },
      });

      if (!question) {
        throw new NotFoundException('Assessment question not found');
      }

      if (question.section.templateId !== assessment.templateId) {
        throw new BadRequestException(
          'Question does not belong to this assessment template',
        );
      }

      if (dto.sectionId && question.sectionId !== dto.sectionId) {
        throw new BadRequestException(
          'Question does not belong to the selected section',
        );
      }
    }

    const finding = this.findingRepository.create({
      facilityAssessmentId: dto.facilityAssessmentId,
      sectionId: dto.sectionId ?? null,
      questionId: dto.questionId ?? null,
      title: dto.title,
      description: dto.description,
      source: FindingSource.MANUAL,
      status: FindingStatus.OPEN,
    });

    const saved = await this.findingRepository.save(finding);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.CREATED,
      actorUserId: actorUserId ?? null,
      entityType: 'FINDING',
      entityId: saved.id,
      description: 'Finding created',
      afterValues: {
        facilityAssessmentId: saved.facilityAssessmentId,
        sectionId: saved.sectionId,
        questionId: saved.questionId,
        source: saved.source,
        status: saved.status,
      },
    });

    return saved;
  }

  // Get all findings for an assessment.
  async findByAssessment(
    facilityAssessmentId: string,
  ): Promise<Finding[]> {
    const assessment = await this.assessmentRepository.findOne({
      where: { id: facilityAssessmentId },
    });

    if (!assessment) {
      throw new NotFoundException('Facility assessment not found');
    }

    return this.findingRepository.find({
      where: { facilityAssessmentId },
      relations: {
        section: true,
        question: true,
      },
      order: {
        createdAt: 'ASC',
      },
    });
  }

  // Get one finding.
  async findOne(id: string): Promise<Finding> {
    const finding = await this.findingRepository.findOne({
      where: { id },
      relations: {
        facilityAssessment: true,
        section: true,
        question: true,
      },
    });

    if (!finding) {
      throw new NotFoundException('Finding not found');
    }

    return finding;
  }

  // Update finding details.
  async update(
    id: string,
    dto: UpdateFindingDto,
    actorUserId?: string | null,
  ): Promise<Finding> {
    const finding = await this.findOne(id);

    const previous = {
      title: finding.title,
      description: finding.description,
    };

    if (dto.title !== undefined) {
      finding.title = dto.title;
    }

    if (dto.description !== undefined) {
      finding.description = dto.description;
    }

    const saved = await this.findingRepository.save(finding);

    const beforeValues: Record<string, unknown> = {};
    const afterValues: Record<string, unknown> = {};

    if (previous.title !== saved.title) {
      beforeValues.title = previous.title;
      afterValues.title = saved.title;
    }

    if (previous.description !== saved.description) {
      beforeValues.description = previous.description;
      afterValues.description = saved.description;
    }

    if (Object.keys(afterValues).length > 0) {
      await this.audit.recordSafe({
        module: AuditModule.EMONC,
        action: AuditAction.UPDATED,
        actorUserId: actorUserId ?? null,
        entityType: 'FINDING',
        entityId: id,
        description: 'Finding updated',
        beforeValues,
        afterValues,
      });
    }

    return saved;
  }

  // Mark finding as addressed.
  async markAsAddressed(
    id: string,
    actorUserId?: string | null,
  ): Promise<Finding> {
    const finding = await this.findOne(id);

    const previousStatus = finding.status;

    finding.status = FindingStatus.ADDRESSED;

    const saved = await this.findingRepository.save(finding);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: actorUserId ?? null,
      entityType: 'FINDING',
      entityId: id,
      description: 'Finding marked as addressed',
      beforeValues: { status: previousStatus },
      afterValues: { status: saved.status },
    });

    return saved;
  }
}
