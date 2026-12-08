
import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Finding } from '../findings/entities/finding.entity.js';
import { FacilityAssessmentsService } from '../facility-assessments/facility-assessments.service.js';
import { CreateRecommendationDto } from './dto/create-recommendation.dto.js';
import { UpdateRecommendationDto } from './dto/update-recommendation.dto.js';
import { Recommendation } from './entities/recommendation.entity.js';
import { RecommendationPriority, RecommendationStatus } from './enums/recommendations.enum.js';

import { AuditService } from '../../../shared/audit/audit.service.js';
import { AuditAction } from '../../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../../shared/audit/enums/audit-module.enum.js';

@Injectable()
export class RecommendationsService {
  constructor(
    private readonly facilityAssessmentsService: FacilityAssessmentsService,
    @InjectRepository(Recommendation)
    private readonly recommendationRepository: Repository<Recommendation>,

    @InjectRepository(Finding)
    private readonly findingRepository: Repository<Finding>,

    private readonly audit: AuditService,
  ) {}

  // Create a recommendation for a finding.
  async create(
    dto: CreateRecommendationDto,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<Recommendation> {
    const finding = await this.findingRepository.findOne({
      where: { id: dto.findingId },
    });

    if (!finding) {
      throw new NotFoundException('Finding not found');
    }

    await this.facilityAssessmentsService.findOne(
      finding.facilityAssessmentId,
      userId,
      organizationAssignmentId,
    );

    if (finding.status === 'ADDRESSED') {
      throw new BadRequestException(
        'Cannot create a recommendation for an addressed finding',
      );
    }

    const recommendation = this.recommendationRepository.create({
      findingId: dto.findingId,
      title: dto.title,
      description: dto.description,
      priority: dto.priority ?? RecommendationPriority.MEDIUM,
      status: RecommendationStatus.PENDING,
      targetDate: dto.targetDate
        ? new Date(dto.targetDate)
        : null,
    });

    const saved = await this.recommendationRepository.save(recommendation);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.CREATED,
      actorUserId: userId,
      entityType: 'RECOMMENDATION',
      entityId: saved.id,
      description: 'Recommendation created',
      afterValues: {
        findingId: saved.findingId,
        priority: saved.priority,
        status: saved.status,
        targetDate: saved.targetDate,
      },
    });

    return saved;
  }

  // Get all recommendations for a finding.
  async findByFinding(
    findingId: string,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<Recommendation[]> {
    const finding = await this.findingRepository.findOne({
      where: { id: findingId },
    });

    if (!finding) {
      throw new NotFoundException('Finding not found');
    }

    await this.facilityAssessmentsService.findOne(
      finding.facilityAssessmentId,
      userId,
      organizationAssignmentId,
    );

    return this.recommendationRepository.find({
      where: { findingId },
      order: {
        createdAt: 'ASC',
      },
    });
  }

  // Get all recommendations for a facility assessment.
  async findByAssessment(
    facilityAssessmentId: string,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<Recommendation[]> {
    await this.facilityAssessmentsService.findOne(
      facilityAssessmentId,
      userId,
      organizationAssignmentId,
    );

    return this.recommendationRepository.find({
      where: {
        finding: {
          facilityAssessmentId,
        },
      },
      relations: {
        finding: true,
      },
      order: {
        createdAt: 'ASC',
      },
    });
  }

  // Get one recommendation.
  async findOne(
    id: string,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<Recommendation> {
    const recommendation = await this.recommendationRepository.findOne({
      where: { id },
      relations: {
        finding: true,
      },
    });

    if (!recommendation) {
      throw new NotFoundException('Recommendation not found');
    }

    await this.facilityAssessmentsService.findOne(
      recommendation.finding.facilityAssessmentId,
      userId,
      organizationAssignmentId,
    );

    return recommendation;
  }

  // Update recommendation details.
  async update(
    id: string,
    dto: UpdateRecommendationDto,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<Recommendation> {
    const recommendation = await this.findOne(id, userId, organizationAssignmentId);

    const previous: Record<string, unknown> = {
      title: recommendation.title,
      description: recommendation.description,
      priority: recommendation.priority,
      targetDate: recommendation.targetDate,
    };

    if (dto.title !== undefined) {
      recommendation.title = dto.title;
    }

    if (dto.description !== undefined) {
      recommendation.description = dto.description;
    }

    if (dto.priority !== undefined) {
      recommendation.priority = dto.priority;
    }

    if (dto.targetDate !== undefined) {
      recommendation.targetDate = dto.targetDate
        ? new Date(dto.targetDate)
        : null;
    }

    const saved = await this.recommendationRepository.save(recommendation);

    const current = saved as unknown as Record<string, unknown>;
    const beforeValues: Record<string, unknown> = {};
    const afterValues: Record<string, unknown> = {};

    for (const key of Object.keys(previous)) {
      const next = current[key] ?? null;

      if (JSON.stringify(previous[key] ?? null) !== JSON.stringify(next)) {
        beforeValues[key] = previous[key] ?? null;
        afterValues[key] = next;
      }
    }

    if (Object.keys(afterValues).length > 0) {
      await this.audit.recordSafe({
        module: AuditModule.EMONC,
        action: AuditAction.UPDATED,
        actorUserId: userId,
        entityType: 'RECOMMENDATION',
        entityId: id,
        description: 'Recommendation updated',
        beforeValues,
        afterValues,
      });
    }

    return saved;
  }

  // Update recommendation status.
  async updateStatus(
    id: string,
    status: RecommendationStatus,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<Recommendation> {
    const recommendation = await this.findOne(id, userId, organizationAssignmentId);

    const previousStatus = recommendation.status;

    recommendation.status = status;

    const saved = await this.recommendationRepository.save(recommendation);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: userId,
      entityType: 'RECOMMENDATION',
      entityId: id,
      description: 'Recommendation status changed',
      beforeValues: { status: previousStatus },
      afterValues: { status: saved.status },
    });

    return saved;
  }
}
