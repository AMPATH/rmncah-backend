
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';

import { FacilityTrainingNeedsAssessment } from './entities/facility-training-needs-assessment.entity.js';
import { FacilityTrainingNeedItem } from './entities/facility-training-needs-item.entity.js';
import { FacilityTrainingNeedModule } from './entities/facility-training-needs-modules.entity.js';

import { CreateTrainingNeedsAssessmentDto } from './dto/create-training-needs-assessment.dto.js';
import { CreateTrainingNeedsItemDto } from './dto/create-training-needs-item.dto.js';
import { UpdateTrainingNeedsItemDto } from './dto/update-training-needs-item.dto.js';

import { TrainingNeedsStatus } from './enums/training-needs-status.enum.js';
import { TrainingNeedsClassification } from './enums/training-needs-classification.enum.js';

import { FacilityAssessmentsService } from '../facility-assessments/facility-assessments.service.js';
import { RecommendationsService } from '../recommendations/recommendations.service.js';
import { TrainingModulesService } from '../../modules/training-modules/training-modules.service.js';
import { TrainingModuleStatus } from '../../modules/training-modules/enum/training-module-status.enum.js';

import { AuditService } from '../../../shared/audit/audit.service.js';
import { AuditAction } from '../../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../../shared/audit/enums/audit-module.enum.js';

@Injectable()
export class TrainingNeedsService {
  constructor(
    @InjectRepository(FacilityTrainingNeedsAssessment)
    private readonly assessmentRepository: Repository<FacilityTrainingNeedsAssessment>,

    @InjectRepository(FacilityTrainingNeedItem)
    private readonly itemRepository: Repository<FacilityTrainingNeedItem>,

    @InjectRepository(FacilityTrainingNeedModule)
    private readonly moduleLinkRepository: Repository<FacilityTrainingNeedModule>,

    private readonly facilityAssessmentsService: FacilityAssessmentsService,
    private readonly recommendationsService: RecommendationsService,
    private readonly trainingModulesService: TrainingModulesService,
    private readonly auditService: AuditService,
    private readonly dataSource: DataSource,
  ) {}

  // -------------------------------------------------------
  // CREATE PARENT TRAINING NEEDS ASSESSMENT
  // -------------------------------------------------------

  async create(
    dto: CreateTrainingNeedsAssessmentDto,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<FacilityTrainingNeedsAssessment> {
    // Confirms that the authenticated mentor can access this assessment.
    await this.facilityAssessmentsService.findOne(
      dto.facilityAssessmentId,
      userId,
      organizationAssignmentId,
    );

    const existing = await this.assessmentRepository.findOne({
      where: { facilityAssessmentId: dto.facilityAssessmentId },
    });

    if (existing) {
      throw new ConflictException(
        'A training needs assessment already exists for this facility assessment.',
      );
    }

    const assessment = this.assessmentRepository.create({
      facilityAssessmentId: dto.facilityAssessmentId,
      preparedBy: userId,
      status: TrainingNeedsStatus.DRAFT,
      submittedBy: null,
      submittedAt: null,
    });

    const saved = await this.assessmentRepository.save(assessment);

    await this.auditService.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.CREATED,
      actorUserId: userId,
      entityType: 'FACILITY_TRAINING_NEEDS_ASSESSMENT',
      entityId: saved.id,
      description: 'Created a facility training needs assessment.',
      afterValues: {
        facilityAssessmentId: saved.facilityAssessmentId,
        status: saved.status,
      },
    });

    return saved;
  }

  // -------------------------------------------------------
  // FIND ASSESSMENT BY FACILITY ASSESSMENT
  // -------------------------------------------------------

  async findByFacilityAssessment(
    facilityAssessmentId: string,
    userId: string,
    organizationAssignmentId: string,
  ) {
    await this.facilityAssessmentsService.findOne(
      facilityAssessmentId,
      userId,
      organizationAssignmentId,
    );

    const assessment = await this.assessmentRepository.findOne({
      where: { facilityAssessmentId },
    });

    if (!assessment) {
      throw new NotFoundException(
        'Training needs assessment not found.',
      );
    }

    return this.getAssessmentWithItems(assessment);
  }

  // -------------------------------------------------------
  // FIND PARENT BY ID
  // -------------------------------------------------------

  async findOne(
    id: string,
    userId: string,
    organizationAssignmentId: string,
  ) {
    const assessment = await this.assessmentRepository.findOne({
      where: { id },
    });

    if (!assessment) {
      throw new NotFoundException(
        'Training needs assessment not found.',
      );
    }

    await this.facilityAssessmentsService.findOne(
      assessment.facilityAssessmentId,
      userId,
      organizationAssignmentId,
    );

    return this.getAssessmentWithItems(assessment);
  }

  // -------------------------------------------------------
  // CREATE TRAINING NEED ITEM
  // -------------------------------------------------------

  async createItem(
    assessmentId: string,
    dto: CreateTrainingNeedsItemDto,
    userId: string,
    organizationAssignmentId: string,
  ) {
    const assessment = await this.getAuthorizedAssessment(
      assessmentId,
      userId,
      organizationAssignmentId,
    );

    this.assertDraft(assessment);

    // A recommendation must belong to this facility assessment.
    const recommendations =
      await this.recommendationsService.findByAssessment(
        assessment.facilityAssessmentId,
        userId,
        organizationAssignmentId,
      );

    const recommendationExists = recommendations.some(
      (recommendation) => recommendation.id === dto.recommendationId,
    );

    if (!recommendationExists) {
      throw new BadRequestException(
        'The selected recommendation does not belong to this facility assessment.',
      );
    }

    const existingItem = await this.itemRepository.findOne({
      where: {
        trainingNeedsAssessmentId: assessment.id,
        recommendationId: dto.recommendationId,
      },
    });

    if (existingItem) {
      throw new ConflictException(
        'This recommendation has already been added to the training needs assessment.',
      );
    }

    const moduleIds = await this.validateModuleSelection(
      dto.classification,
      dto.trainingModuleIds,
    );

    const savedItem = await this.dataSource.transaction(
      async (manager) => {
        const itemRepository = manager.getRepository(
          FacilityTrainingNeedItem,
        );

        const moduleRepository = manager.getRepository(
          FacilityTrainingNeedModule,
        );

        const item = itemRepository.create({
          trainingNeedsAssessmentId: assessment.id,
          recommendationId: dto.recommendationId,
          classification: dto.classification ?? null,
          justification: dto.justification ?? null,
          targetCadres: dto.targetCadres ?? null,
          competencies: dto.competencies ?? null,
          learningObjectives: dto.learningObjectives ?? null,
          interventionDetails: dto.interventionDetails ?? null,
        });

        const saved = await itemRepository.save(item);

        if (moduleIds.length > 0) {
          await moduleRepository.save(
            moduleIds.map((trainingModuleId) =>
              moduleRepository.create({
                trainingNeedItemId: saved.id,
                trainingModuleId,
              }),
            ),
          );
        }

        return saved;
      },
    );

    await this.auditService.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.CREATED,
      actorUserId: userId,
      entityType: 'FACILITY_TRAINING_NEEDS_ITEM',
      entityId: savedItem.id,
      description: 'Added a recommendation to the training needs assessment.',
      afterValues: {
        trainingNeedsAssessmentId: assessment.id,
        recommendationId: savedItem.recommendationId,
        classification: savedItem.classification,
        trainingModuleIds: moduleIds,
      },
    });

    return this.getItemWithModules(savedItem.id);
  }

  // -------------------------------------------------------
  // UPDATE TRAINING NEED ITEM
  // -------------------------------------------------------

  async updateItem(
    assessmentId: string,
    itemId: string,
    dto: UpdateTrainingNeedsItemDto,
    userId: string,
    organizationAssignmentId: string,
  ) {
    const assessment = await this.getAuthorizedAssessment(
      assessmentId,
      userId,
      organizationAssignmentId,
    );

    this.assertDraft(assessment);

    const item = await this.itemRepository.findOne({
      where: {
        id: itemId,
        trainingNeedsAssessmentId: assessment.id,
      },
    });

    if (!item) {
      throw new NotFoundException(
        'Training needs item not found.',
      );
    }

    if (
      dto.recommendationId &&
      dto.recommendationId !== item.recommendationId
    ) {
      throw new BadRequestException(
        'The recommendation linked to an item cannot be changed.',
      );
    }

    const beforeValues = {
      classification: item.classification,
      justification: item.justification,
      targetCadres: item.targetCadres,
      competencies: item.competencies,
      learningObjectives: item.learningObjectives,
      interventionDetails: item.interventionDetails,
    };

    const nextClassification =
      dto.classification !== undefined
        ? dto.classification
        : item.classification;

    const moduleIds = await this.validateModuleSelection(
      nextClassification ?? undefined,
      dto.trainingModuleIds,
    );

    const savedItem = await this.dataSource.transaction(
      async (manager) => {
        const itemRepository = manager.getRepository(
          FacilityTrainingNeedItem,
        );

        const moduleRepository = manager.getRepository(
          FacilityTrainingNeedModule,
        );

        if (dto.classification !== undefined) {
          item.classification = dto.classification;
        }

        if (dto.justification !== undefined) {
          item.justification = dto.justification;
        }

        if (dto.targetCadres !== undefined) {
          item.targetCadres = dto.targetCadres;
        }

        if (dto.competencies !== undefined) {
          item.competencies = dto.competencies;
        }

        if (dto.learningObjectives !== undefined) {
          item.learningObjectives = dto.learningObjectives;
        }

        if (dto.interventionDetails !== undefined) {
          item.interventionDetails = dto.interventionDetails;
        }

        const saved = await itemRepository.save(item);

        // Non-training items must never retain training-module links.
        if (
          nextClassification ===
          TrainingNeedsClassification.NON_TRAINING
        ) {
          await moduleRepository.delete({
            trainingNeedItemId: saved.id,
          });
        } else if (dto.trainingModuleIds !== undefined) {
          // Replace links only when the client explicitly supplies them.
          await moduleRepository.delete({
            trainingNeedItemId: saved.id,
          });

          if (moduleIds.length > 0) {
            await moduleRepository.save(
              moduleIds.map((trainingModuleId) =>
                moduleRepository.create({
                  trainingNeedItemId: saved.id,
                  trainingModuleId,
                }),
              ),
            );
          }
        }

        return saved;
      },
    );

    await this.auditService.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: userId,
      entityType: 'FACILITY_TRAINING_NEEDS_ITEM',
      entityId: savedItem.id,
      description: 'Updated a training needs assessment item.',
      beforeValues,
      afterValues: {
        classification: savedItem.classification,
        justification: savedItem.justification,
        targetCadres: savedItem.targetCadres,
        competencies: savedItem.competencies,
        learningObjectives: savedItem.learningObjectives,
        interventionDetails: savedItem.interventionDetails,
        trainingModuleIds:
          nextClassification ===
          TrainingNeedsClassification.NON_TRAINING
            ? []
            : dto.trainingModuleIds !== undefined
              ? moduleIds
              : undefined,
      },
    });

    return this.getItemWithModules(savedItem.id);
  }

  // -------------------------------------------------------
  // SUBMIT TRAINING NEEDS ASSESSMENT
  // -------------------------------------------------------

  async submit(
    assessmentId: string,
    userId: string,
    organizationAssignmentId: string,
  ) {
    const assessment = await this.getAuthorizedAssessment(
      assessmentId,
      userId,
      organizationAssignmentId,
    );

    this.assertDraft(assessment);

    const recommendations =
      await this.recommendationsService.findByAssessment(
        assessment.facilityAssessmentId,
        userId,
        organizationAssignmentId,
      );

    const items = await this.itemRepository.find({
      where: { trainingNeedsAssessmentId: assessment.id },
    });

    if (recommendations.length === 0) {
      throw new BadRequestException(
        'There are no recommendations to submit.',
      );
    }

    const itemsByRecommendation = new Map(
      items.map((item) => [item.recommendationId, item]),
    );

    const missingClassifications = recommendations.filter(
      (recommendation) => {
        const item = itemsByRecommendation.get(recommendation.id);

        return !item || !item.classification;
      },
    );

    if (missingClassifications.length > 0) {
      throw new BadRequestException(
        'Every recommendation must be classified before submission.',
      );
    }

    for (const item of items) {
      if (
        item.classification ===
        TrainingNeedsClassification.TRAINING
      ) {
        if (
          !item.targetCadres?.length ||
          !item.competencies?.length
        ) {
          throw new BadRequestException(
            'Training items must specify target cadres and competencies.',
          );
        }

        const moduleLinks = await this.moduleLinkRepository.find({
          where: { trainingNeedItemId: item.id },
          relations: { trainingModule: true },
        });

        if (moduleLinks.length === 0) {
          throw new BadRequestException(
            'Every training item must be linked to at least one published EmONC training module.',
          );
        }

        for (const link of moduleLinks) {
          if (
            link.trainingModule.status !==
            TrainingModuleStatus.PUBLISHED
          ) {
            throw new BadRequestException(
              'Only published training modules can be linked to a submitted training needs assessment.',
            );
          }
        }
      }

      if (
        item.classification ===
        TrainingNeedsClassification.NON_TRAINING
      ) {
        if (!item.interventionDetails?.trim()) {
          throw new BadRequestException(
            'Non-training items must include intervention details.',
          );
        }

        const existingLinks = await this.moduleLinkRepository.count({
          where: { trainingNeedItemId: item.id },
        });

        if (existingLinks > 0) {
          throw new BadRequestException(
            'Non-training items cannot have training module links.',
          );
        }
      }
    }

    const beforeValues = {
      status: assessment.status,
      submittedBy: assessment.submittedBy,
      submittedAt: assessment.submittedAt,
    };

    assessment.status = TrainingNeedsStatus.SUBMITTED;
    assessment.submittedBy = userId;
    assessment.submittedAt = new Date();

    const saved = await this.assessmentRepository.save(assessment);

    await this.auditService.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.SUBMITTED,
      actorUserId: userId,
      entityType: 'FACILITY_TRAINING_NEEDS_ASSESSMENT',
      entityId: saved.id,
      description: 'Submitted a facility training needs assessment.',
      beforeValues,
      afterValues: {
        status: saved.status,
        submittedBy: saved.submittedBy,
        submittedAt: saved.submittedAt,
      },
    });

    return this.getAssessmentWithItems(saved);
  }

  // -------------------------------------------------------
  // PRIVATE HELPERS
  // -------------------------------------------------------

  private async getAuthorizedAssessment(
    assessmentId: string,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<FacilityTrainingNeedsAssessment> {
    const assessment = await this.assessmentRepository.findOne({
      where: { id: assessmentId },
    });

    if (!assessment) {
      throw new NotFoundException(
        'Training needs assessment not found.',
      );
    }

    await this.facilityAssessmentsService.findOne(
      assessment.facilityAssessmentId,
      userId,
      organizationAssignmentId,
    );

    return assessment;
  }

  private assertDraft(
    assessment: FacilityTrainingNeedsAssessment,
  ): void {
    if (assessment.status !== TrainingNeedsStatus.DRAFT) {
      throw new ForbiddenException(
        'This training needs assessment is no longer editable.',
      );
    }
  }

  private async validateModuleSelection(
    classification?: TrainingNeedsClassification,
    trainingModuleIds?: string[],
  ): Promise<string[]> {
    const uniqueIds = [...new Set(trainingModuleIds ?? [])];

    if (
      classification ===
      TrainingNeedsClassification.NON_TRAINING
    ) {
      if (uniqueIds.length > 0) {
        throw new BadRequestException(
          'Training modules cannot be assigned to a non-training item.',
        );
      }

      return [];
    }

    for (const moduleId of uniqueIds) {
      const trainingModule =
        await this.trainingModulesService.findOne(moduleId);

      if (
        trainingModule.status !== TrainingModuleStatus.PUBLISHED
      ) {
        throw new BadRequestException(
          `Training module ${moduleId} is not published.`,
        );
      }
    }

    return uniqueIds;
  }

  private async getItemWithModules(itemId: string) {
    const item = await this.itemRepository.findOne({
      where: { id: itemId },
      relations: {
        recommendation: true,
      },
    });

    if (!item) {
      throw new NotFoundException(
        'Training needs item not found.',
      );
    }

    const moduleLinks = await this.moduleLinkRepository.find({
      where: { trainingNeedItemId: item.id },
      relations: {
        trainingModule: true,
      },
      order: { createdAt: 'ASC' },
    });

    return {
      ...item,
      trainingModules: moduleLinks.map((link) => link.trainingModule),
    };
  }

  private async getAssessmentWithItems(
    assessment: FacilityTrainingNeedsAssessment,
  ) {
    const items = await this.itemRepository.find({
      where: { trainingNeedsAssessmentId: assessment.id },
      relations: {
        recommendation: true,
      },
      order: { createdAt: 'ASC' },
    });

    const itemsWithModules = await Promise.all(
      items.map((item) => this.getItemWithModules(item.id)),
    );

    return {
      ...assessment,
      items: itemsWithModules,
    };
  }
}
