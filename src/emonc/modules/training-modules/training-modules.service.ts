import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { TrainingModule } from './entities/training-module.entity.js';
import { ModuleSection } from '../module-sections/entities/module-section.entity.js';
import { LearningMaterial } from '../learning-materials/entities/learning-material.entity.js';

import { CreateTrainingModuleDto } from './dto/create-training-module.dto.js';
import { UpdateTrainingModuleDto } from './dto/update-training-module.dto.js';
import { TrainingModuleQueryDto } from './dto/training-module-query.dto.js';

import { TrainingModuleStatus } from './enum/training-module-status.enum.js';

import { AuditService } from '../../../shared/audit/audit.service.js';
import { AuditAction } from '../../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../../shared/audit/enums/audit-module.enum.js';
import { FileStorageService } from '../../../shared/file-storage/file-storage.service.js';

@Injectable()
export class TrainingModulesService {
  private readonly logger = new Logger(TrainingModulesService.name);

  constructor(
    @InjectRepository(TrainingModule)
    private readonly trainingModuleRepository: Repository<TrainingModule>,

    @InjectRepository(ModuleSection)
    private readonly moduleSectionRepository: Repository<ModuleSection>,

    @InjectRepository(LearningMaterial)
    private readonly learningMaterialRepository: Repository<LearningMaterial>,

    private readonly audit: AuditService,
    private readonly fileStorage: FileStorageService,
  ) {}

  // Create a training module.
  async create(
    createTrainingModuleDto: CreateTrainingModuleDto,
    actorUserId?: string | null,
  ): Promise<TrainingModule> {
    const trainingModule = this.trainingModuleRepository.create({
      ...createTrainingModuleDto,
      status: TrainingModuleStatus.DRAFT,
      publishedAt: null,
    });

    const saved =
      await this.trainingModuleRepository.save(trainingModule);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.CREATED,
      actorUserId: actorUserId ?? null,
      entityType: 'TRAINING_MODULE',
      entityId: saved.id,
      description: 'Training module created',
      afterValues: {
        status: saved.status,
      },
    });

    return saved;
  }

  // Retrieve all training modules with pagination and filtering.
  async findAll(query: TrainingModuleQueryDto) {
    const { page = 1, limit = 10, status } = query;

    const [data, total] =
      await this.trainingModuleRepository.findAndCount({
        where: status ? { status } : {},
        order: {
          createdAt: 'DESC',
        },
        skip: (page - 1) * limit,
        take: limit,
      });

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // Retrieve one training module.
  async findOne(id: string): Promise<TrainingModule> {
    const trainingModule =
      await this.trainingModuleRepository.findOne({
        where: { id },
      });

    if (!trainingModule) {
      throw new NotFoundException(
        `Training module with ID ${id} not found`,
      );
    }

    return trainingModule;
  }

  // Update a training module.
  async update(
    id: string,
    updateTrainingModuleDto: UpdateTrainingModuleDto,
    actorUserId?: string | null,
  ): Promise<TrainingModule> {
    const trainingModule = await this.findOne(id);

    if (trainingModule.status === TrainingModuleStatus.PUBLISHED) {
      throw new BadRequestException(
        'Unpublish the training module before updating it',
      );
    }

    const changedKeys = Object.keys(updateTrainingModuleDto);

    const current = trainingModule as unknown as Record<
      string,
      unknown
    >;

    const previousValues: Record<string, unknown> = {};

    for (const key of changedKeys) {
      previousValues[key] = current[key] ?? null;
    }

    Object.assign(trainingModule, updateTrainingModuleDto);

    const saved =
      await this.trainingModuleRepository.save(trainingModule);

    const savedValues = saved as unknown as Record<
      string,
      unknown
    >;

    const beforeValues: Record<string, unknown> = {};
    const afterValues: Record<string, unknown> = {};

    for (const key of changedKeys) {
      const previous = previousValues[key];
      const next = savedValues[key] ?? null;

      if (JSON.stringify(previous) !== JSON.stringify(next)) {
        beforeValues[key] = previous;
        afterValues[key] = next;
      }
    }

    if (Object.keys(afterValues).length > 0) {
      await this.audit.recordSafe({
        module: AuditModule.EMONC,
        action: AuditAction.UPDATED,
        actorUserId: actorUserId ?? null,
        entityType: 'TRAINING_MODULE',
        entityId: id,
        description: 'Training module updated',
        beforeValues,
        afterValues,
      });
    }

    return saved;
  }

  // Publish a training module.
  async publish(
    id: string,
    actorUserId?: string | null,
  ): Promise<TrainingModule> {
    const trainingModule = await this.findOne(id);

    if (trainingModule.status === TrainingModuleStatus.PUBLISHED) {
      throw new BadRequestException(
        'Training module is already published',
      );
    }

    const previousStatus = trainingModule.status;
    const previousPublishedAt = trainingModule.publishedAt;

    // A module must have at least one active section.
    const activeSections =
      await this.moduleSectionRepository.find({
        where: {
          trainingModuleId: id,
          isActive: true,
        },
        order: {
          displayOrder: 'ASC',
        },
      });

    if (activeSections.length === 0) {
      throw new BadRequestException(
        'A training module must have at least one active section before publishing',
      );
    }

    // Every active section must have its own complete PDF attachment.
    const sectionsMissingPdf = activeSections.filter(
      (section) =>
        !section.storageKey ||
        !section.fileName ||
        section.mimeType !== 'application/pdf' ||
        !section.fileSize ||
        section.fileSize <= 0,
    );

    if (sectionsMissingPdf.length > 0) {
      const sectionTitles = sectionsMissingPdf
        .map((section) => section.title)
        .join(', ');

      throw new BadRequestException(
        `Every active section must have its own valid PDF before publishing. Missing or invalid PDFs: ${sectionTitles}`,
      );
    }

    trainingModule.status = TrainingModuleStatus.PUBLISHED;
    trainingModule.publishedAt = new Date();

    const saved =
      await this.trainingModuleRepository.save(trainingModule);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: actorUserId ?? null,
      entityType: 'TRAINING_MODULE',
      entityId: id,
      description: 'Training module published',
      beforeValues: {
        status: previousStatus,
        publishedAt: previousPublishedAt,
      },
      afterValues: {
        status: saved.status,
        publishedAt: saved.publishedAt,
      },
    });

    return saved;
  }

  // Unpublish a training module.
  async unpublish(
    id: string,
    actorUserId?: string | null,
  ): Promise<TrainingModule> {
    const trainingModule = await this.findOne(id);

    if (trainingModule.status !== TrainingModuleStatus.PUBLISHED) {
      throw new BadRequestException(
        'Training module is not currently published',
      );
    }

    const previousStatus = trainingModule.status;
    const previousPublishedAt = trainingModule.publishedAt;

    trainingModule.status = TrainingModuleStatus.DRAFT;
    trainingModule.publishedAt = null;

    const saved =
      await this.trainingModuleRepository.save(trainingModule);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: actorUserId ?? null,
      entityType: 'TRAINING_MODULE',
      entityId: id,
      description: 'Training module unpublished',
      beforeValues: {
        status: previousStatus,
        publishedAt: previousPublishedAt,
      },
      afterValues: {
        status: saved.status,
        publishedAt: saved.publishedAt,
      },
    });

    return saved;
  }

  // Delete a training module.
  async remove(
    id: string,
    actorUserId?: string | null,
  ): Promise<void> {
    const trainingModule = await this.findOne(id);

    if (trainingModule.status === TrainingModuleStatus.PUBLISHED) {
      throw new BadRequestException(
        'Unpublish the training module before deleting it',
      );
    }

    const removedStatus = trainingModule.status;

    // Collect keys first: the cascade removes the rows that hold them.
    const sections = await this.moduleSectionRepository.find({
      where: { trainingModuleId: id },
    });
    const materials = await this.learningMaterialRepository.find({
      where: { trainingModuleId: id },
    });
    const storageKeys = [...sections, ...materials]
      .map((record) => record.storageKey)
      .filter((key): key is string => Boolean(key));

    await this.trainingModuleRepository.remove(trainingModule);

    // Delete files only after the database delete has succeeded.
    await this.deleteStoredFiles(storageKeys);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.DELETED,
      actorUserId: actorUserId ?? null,
      entityType: 'TRAINING_MODULE',
      entityId: id,
      description: 'Training module deleted',
      beforeValues: {
        status: removedStatus,
      },
    });
  }

  private async deleteStoredFiles(keys: string[]): Promise<void> {
    for (const key of keys) {
      try {
        await this.fileStorage.delete(key);
      } catch (error) {
        this.logger.warn(
          `Could not delete training module object ${key}: ${
            error instanceof Error ? error.message : 'Unknown error'
          }`,
        );
      }
    }
  }
}
