import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { CasesService } from '../cases/cases.service.js';
import { CaseContributingFactor } from '../cases/entities/case-contributing-factor.entity.js';
import { CaseStatus } from '../cases/enums/case.enum.js';

import { CaseRecommendation } from './entities/case-recommendation.entity.js';
import { CreateCaseRecommendationDto } from './dto/create-case-recommendation.dto.js';

import { AuditService } from '../../shared/audit/audit.service.js';
import { AuditAction } from '../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../shared/audit/enums/audit-module.enum.js';

@Injectable()
export class RecommendationsService {
  constructor(
    private readonly casesService: CasesService,
    @InjectRepository(CaseRecommendation)
    private readonly recommendationRepository: Repository<CaseRecommendation>,
    @InjectRepository(CaseContributingFactor)
    private readonly caseContributingFactorRepository: Repository<CaseContributingFactor>,

    private readonly audit: AuditService,
  ) {}

  /**
   * Creates a recommendation submitted by the original case reporter.
   *
   * Reporter recommendations can only be added while the case is DRAFT.
   */
  async create(
    caseId: string,
    dto: CreateCaseRecommendationDto,
    userId: string,
    assignmentId: string,
  ) {
    const caseRecord = await this.casesService.findOne(
      caseId,
      userId,
      assignmentId,
    );

    if (caseRecord.reportedBy !== userId) {
      throw new ForbiddenException(
        'Only the original case reporter can submit reporter recommendations.',
      );
    }

    if (caseRecord.status !== CaseStatus.DRAFT) {
      throw new BadRequestException(
        'Reporter recommendations can only be added while the case is a draft.',
      );
    }

    const caseFactor = await this.caseContributingFactorRepository.findOne({
      where: {
        id: dto.caseContributingFactorId,
        caseId,
        reporterSelected: true,
        isActive: true,
      },
    });

    if (!caseFactor) {
      throw new BadRequestException(
        'The selected contributing factor is not an active reporter-selected gap for this case.',
      );
    }

    const recommendation = this.recommendationRepository.create({
      caseId,
      caseContributingFactorId: caseFactor.id,
      recommendation: dto.recommendation.trim(),
    });

    const saved = await this.recommendationRepository.save(recommendation);

    await this.audit.recordSafe({
      module: AuditModule.MPDSR,
      action: AuditAction.CREATED,
      actorUserId: userId,
      entityType: 'CASE_RECOMMENDATION',
      entityId: saved.id,
      description: 'MPDSR case recommendation created',
      metadata: { caseId, caseContributingFactorId: caseFactor.id },
    });

    return saved;
  }

  /**
   * Retrieves recommendations for an accessible case.
   *
   * Available to both reporter and Chair during the workflow.
   */
  async findAll(caseId: string, userId: string, assignmentId: string) {
    await this.casesService.findOne(caseId, userId, assignmentId);

    return this.recommendationRepository.find({
      where: { caseId },
      relations: {
        caseContributingFactor: {
          contributingFactor: true,
        },
      },
      order: {
        createdAt: 'ASC',
      },
    });
  }
}
