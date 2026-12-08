
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { ModuleSection } from './entities/module-section.entity.js';
import { TrainingModule } from '../training-modules/entities/training-module.entity.js';

import { CreateModuleSectionDto } from './dto/create-module-section.dto.js';
import { UpdateModuleSectionDto } from './dto/update-module-section.dto.js';

import { TrainingModuleStatus } from '../training-modules/enum/training-module-status.enum.js';

import { AuditService } from '../../../shared/audit/audit.service.js';
import { AuditAction } from '../../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../../shared/audit/enums/audit-module.enum.js';

@Injectable()
export class ModuleSectionsService {
  constructor(
    @InjectRepository(ModuleSection)
    private readonly moduleSectionRepository: Repository<ModuleSection>,

    @InjectRepository(TrainingModule)
    private readonly trainingModuleRepository: Repository<TrainingModule>,

    private readonly audit: AuditService,
  ) {}

  // Verify that a training module exists
  private async findTrainingModule(id: string): Promise<TrainingModule> {
    const trainingModule = await this.trainingModuleRepository.findOne({
      where: { id },
    });

    if (!trainingModule) {
      throw new NotFoundException(
        `Training module with ID ${id} not found`,
      );
    }

    return trainingModule;
  }

  // Ensure that the parent module can still be edited
  private async ensureModuleIsEditable(
    trainingModuleId: string,
  ): Promise<TrainingModule> {
    const trainingModule = await this.findTrainingModule(trainingModuleId);

    if (trainingModule.status === TrainingModuleStatus.PUBLISHED) {
      throw new BadRequestException(
        'Unpublish the training module before modifying its sections',
      );
    }

    return trainingModule;
  }

  // Create a section under a training module
  async create(
    createModuleSectionDto: CreateModuleSectionDto,
    actorUserId?: string | null,
  ): Promise<ModuleSection> {
    const { trainingModuleId, ...sectionData } = createModuleSectionDto;

    const trainingModule =
      await this.ensureModuleIsEditable(trainingModuleId);

    const section = this.moduleSectionRepository.create({
      ...sectionData,
      trainingModule,
      trainingModuleId,
      description: sectionData.description ?? null,
      isActive: true,
    });

    const saved = await this.moduleSectionRepository.save(section);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.CREATED,
      actorUserId: actorUserId ?? null,
      entityType: 'MODULE_SECTION',
      entityId: saved.id,
      description: 'Module section created',
      metadata: { trainingModuleId },
    });

    return saved;
  }

  // Retrieve all sections belonging to a training module
  async findAll(trainingModuleId: string): Promise<ModuleSection[]> {
    await this.findTrainingModule(trainingModuleId);

    return this.moduleSectionRepository.find({
      where: { trainingModuleId },
      order: {
        displayOrder: 'ASC',
        createdAt: 'ASC',
      },
    });
  }

  // Retrieve one section
  async findOne(id: string): Promise<ModuleSection> {
    const section = await this.moduleSectionRepository.findOne({
      where: { id },
    });

    if (!section) {
      throw new NotFoundException(
        `Module section with ID ${id} not found`,
      );
    }

    return section;
  }

  // Update a section
  async update(
    id: string,
    updateModuleSectionDto: UpdateModuleSectionDto,
    actorUserId?: string | null,
  ): Promise<ModuleSection> {
    const section = await this.findOne(id);

    await this.ensureModuleIsEditable(section.trainingModuleId);

    const { trainingModuleId, ...sectionData } =
      updateModuleSectionDto;

    if (
      trainingModuleId &&
      trainingModuleId !== section.trainingModuleId
    ) {
      throw new BadRequestException(
        'A section cannot be moved to another training module',
      );
    }

    const changedKeys = Object.keys(sectionData);
    const current = section as unknown as Record<string, unknown>;
    const previousValues: Record<string, unknown> = {};

    for (const key of changedKeys) {
      previousValues[key] = current[key] ?? null;
    }

    Object.assign(section, sectionData);

    const saved = await this.moduleSectionRepository.save(section);

    const savedValues = saved as unknown as Record<string, unknown>;
    const beforeValues: Record<string, unknown> = {};
    const afterValues: Record<string, unknown> = {};

    for (const key of changedKeys) {
      const next = savedValues[key] ?? null;

      if (JSON.stringify(previousValues[key]) !== JSON.stringify(next)) {
        beforeValues[key] = previousValues[key];
        afterValues[key] = next;
      }
    }

    if (Object.keys(afterValues).length > 0) {
      await this.audit.recordSafe({
        module: AuditModule.EMONC,
        action: AuditAction.UPDATED,
        actorUserId: actorUserId ?? null,
        entityType: 'MODULE_SECTION',
        entityId: id,
        description: 'Module section updated',
        beforeValues,
        afterValues,
        metadata: { trainingModuleId: saved.trainingModuleId },
      });
    }

    return saved;
  }

  // Delete a section
  async remove(id: string, actorUserId?: string | null): Promise<void> {
    const section = await this.findOne(id);

    await this.ensureModuleIsEditable(section.trainingModuleId);

    const trainingModuleId = section.trainingModuleId;

    await this.moduleSectionRepository.remove(section);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.DELETED,
      actorUserId: actorUserId ?? null,
      entityType: 'MODULE_SECTION',
      entityId: id,
      description: 'Module section deleted',
      metadata: { trainingModuleId },
    });
  }
}
