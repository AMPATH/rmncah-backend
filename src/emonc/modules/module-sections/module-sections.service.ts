
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import {
  FileStorageService,
  type DownloadObjectResult,
} from '../../../shared/file-storage/file-storage.service.js';

import { ModuleSection } from './entities/module-section.entity.js';
import { TrainingModule } from '../training-modules/entities/training-module.entity.js';
import { CohortModuleAssignment } from '../../cohorts/cohort-module-assignments/entities/cohort-module-assignment.entity.js';
import { CohortStatus } from '../../cohorts/enum/cohorts.enum.js';
import { ProgressService } from '../../progress/progress.service.js';
import { EmoncRole } from '../../../shared/enums/emonc-role.enum.js';
import { UserRoleAssignment } from '../../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';

import { CreateModuleSectionDto } from './dto/create-module-section.dto.js';
import { UpdateModuleSectionDto } from './dto/update-module-section.dto.js';

import { TrainingModuleStatus } from '../training-modules/enum/training-module-status.enum.js';

import { AuditService } from '../../../shared/audit/audit.service.js';
import { AuditAction } from '../../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../../shared/audit/enums/audit-module.enum.js';

@Injectable()
export class ModuleSectionsService {
  private readonly logger = new Logger(ModuleSectionsService.name);

  constructor(
    @InjectRepository(ModuleSection)
    private readonly moduleSectionRepository: Repository<ModuleSection>,

    @InjectRepository(TrainingModule)
    private readonly trainingModuleRepository: Repository<TrainingModule>,

    private readonly audit: AuditService,

    private readonly fileStorage: FileStorageService,

    @InjectRepository(CohortModuleAssignment)
    private readonly cohortModuleAssignmentRepository: Repository<CohortModuleAssignment>,

    @InjectRepository(UserRoleAssignment)
    private readonly userRoleAssignmentRepository: Repository<UserRoleAssignment>,

    private readonly progressService: ProgressService,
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
  ): Promise<Omit<ModuleSection, 'storageKey'>> {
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

    return this.toResponse(saved);
  }

  // Retrieve sections without exposing internal object-storage keys.
  async findAllResponse(
    trainingModuleId: string,
  ): Promise<Array<Omit<ModuleSection, 'storageKey'>>> {
    await this.findTrainingModule(trainingModuleId);

    const sections = await this.moduleSectionRepository.find({
      where: { trainingModuleId },
      order: {
        displayOrder: 'ASC',
        createdAt: 'ASC',
      },
    });

    return sections.map((section) => this.toResponse(section));
  }

  // Retrieve one section without exposing its object-storage key.
  async findOneResponse(
    id: string,
  ): Promise<Omit<ModuleSection, 'storageKey'>> {
    return this.toResponse(await this.findOne(id));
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
  ): Promise<Omit<ModuleSection, 'storageKey'>> {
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

    return this.toResponse(saved);
  }

  // Upload or replace the PDF attached to a section.
  async uploadPdf(
    id: string,
    file: Express.Multer.File,
    actorUserId?: string | null,
  ): Promise<Omit<ModuleSection, 'storageKey'>> {
    if (!file || !Buffer.isBuffer(file.buffer) || file.size === 0) {
      throw new BadRequestException('A non-empty PDF file is required');
    }

    if (
      file.mimetype !== 'application/pdf' ||
      file.buffer.subarray(0, 5).toString('ascii') !== '%PDF-'
    ) {
      throw new BadRequestException('The uploaded file must be a valid PDF');
    }

    const section = await this.findOne(id);
    await this.ensureModuleIsEditable(section.trainingModuleId);

    const key =
      `emonc/modules/${section.trainingModuleId}/sections/${section.id}/${randomUUID()}.pdf`;

    await this.fileStorage.upload({
      key,
      body: file.buffer,
      contentType: 'application/pdf',
      contentLength: file.size,
    });

    const previousKey = section.storageKey;

    section.storageKey = key;
    section.fileName = file.originalname.slice(0, 255);
    section.mimeType = 'application/pdf';
    section.fileSize = file.size;

    let saved: ModuleSection;

    try {
      saved = await this.moduleSectionRepository.save(section);
    } catch (error) {
      await this.deleteStoredPdf(key);
      throw error;
    }

    if (previousKey) {
      await this.deleteStoredPdf(previousKey);
    }

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: actorUserId ?? null,
      entityType: 'MODULE_SECTION',
      entityId: saved.id,
      description: previousKey
        ? 'Module section PDF replaced'
        : 'Module section PDF uploaded',
      metadata: {
        trainingModuleId: saved.trainingModuleId,
        fileName: saved.fileName,
        fileSize: saved.fileSize,
        replacedExistingFile: Boolean(previousKey),
      },
    });

    return this.toResponse(saved);
  }

  // Remove the PDF attached to a section without deleting the section.
  async removePdf(
    id: string,
    actorUserId?: string | null,
  ): Promise<void> {
    const section = await this.findOne(id);
    await this.ensureModuleIsEditable(section.trainingModuleId);

    if (!section.storageKey) {
      throw new NotFoundException('This section does not have an uploaded PDF');
    }

    const previousKey = section.storageKey;

    section.storageKey = null;
    section.fileName = null;
    section.mimeType = null;
    section.fileSize = null;

    await this.moduleSectionRepository.save(section);
    await this.deleteStoredPdf(previousKey);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: actorUserId ?? null,
      entityType: 'MODULE_SECTION',
      entityId: section.id,
      description: 'Module section PDF removed',
      metadata: {
        trainingModuleId: section.trainingModuleId,
      },
    });
  }

  // Generate a short-lived download URL after checking the learner's access.
  async downloadPdf(
    id: string,
    userId: string,
    progressId?: string,
  ): Promise<DownloadObjectResult & { fileName: string }> {
    if (!userId) {
      throw new BadRequestException('Authenticated user is required');
    }

    const section = await this.moduleSectionRepository.findOne({
      where: { id, isActive: true },
      relations: { trainingModule: true },
    });

    if (!section) {
      throw new NotFoundException('Active module section not found');
    }

    if (section.trainingModule.status !== TrainingModuleStatus.PUBLISHED) {
      throw new NotFoundException('Published training module not found');
    }

    if (!section.storageKey) {
      throw new NotFoundException('This section does not have an uploaded PDF');
    }

    const assignments = await this.userRoleAssignmentRepository
      .createQueryBuilder('assignment')
      .innerJoinAndSelect('assignment.role', 'role')
      .where('assignment.userId = :userId', { userId })
      .andWhere('role.module = :module', { module: 'EMONC' })
      .andWhere('role.isActive = :roleActive', { roleActive: true })
      .andWhere('assignment.revokedAt IS NULL')
      .andWhere(
        '(assignment.expiresAt IS NULL OR assignment.expiresAt > CURRENT_TIMESTAMP)',
      )
      .getMany();

    const activeRoles = assignments.map((assignment) => assignment.role.code);

    if (activeRoles.includes(EmoncRole.PROGRAM_LEAD)) {
      // Program Leads can access published section PDFs without a progress record.
    } else if (activeRoles.includes(EmoncRole.MENTOR)) {
      const mentorAssignmentCount = await this.cohortModuleAssignmentRepository
        .createQueryBuilder('moduleAssignment')
        .innerJoin('moduleAssignment.cohort', 'cohort')
        .where('moduleAssignment.trainingModuleId = :trainingModuleId', {
          trainingModuleId: section.trainingModuleId,
        })
        .andWhere('cohort.mentorId = :userId', { userId })
        .andWhere('cohort.status = :status', {
          status: CohortStatus.ACTIVE,
        })
        .getCount();

      if (mentorAssignmentCount === 0) {
        throw new ForbiddenException(
          'You are not assigned to an active cohort using this module',
        );
      }
    } else if (activeRoles.includes(EmoncRole.MENTEE)) {
      if (!progressId) {
        throw new BadRequestException(
          'progressId is required when a mentee downloads a section PDF',
        );
      }

      await this.progressService.assertSectionUnlocked(
        userId,
        progressId,
        section.id,
      );
    } else {
      throw new ForbiddenException(
        'You do not have permission to download this section PDF',
      );
    }

    const download = await this.fileStorage.download(section.storageKey);

    return {
      ...download,
      fileName: section.fileName ?? 'module-section.pdf',
    };
  }

  private toResponse(
    section: ModuleSection,
  ): Omit<ModuleSection, 'storageKey'> {
    const { storageKey, ...response } = section;
    return response;
  }

  private async deleteStoredPdf(key: string): Promise<void> {
    try {
      await this.fileStorage.delete(key);
    } catch (error) {
      this.logger.warn(
        `Could not delete module section PDF object: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      );
    }
  }

  // Delete a section
  async remove(id: string, actorUserId?: string | null): Promise<void> {
    const section = await this.findOne(id);

    await this.ensureModuleIsEditable(section.trainingModuleId);

    const trainingModuleId = section.trainingModuleId;
    const storageKey = section.storageKey;

    await this.moduleSectionRepository.remove(section);

    if (storageKey) {
      await this.deleteStoredPdf(storageKey);
    }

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
