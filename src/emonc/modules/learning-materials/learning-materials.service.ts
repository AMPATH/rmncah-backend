
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { createReadStream } from 'node:fs';
import { access, unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { LearningMaterial } from './entities/learning-material.entity.js';
import { TrainingModule } from '../training-modules/entities/training-module.entity.js';

import { CohortMentee } from '../../cohorts/entities/cohort-mentee.entity.js';
import { CohortModuleAssignment } from '../../cohorts/cohort-module-assignments/entities/cohort-module-assignment.entity.js';

import { UserRoleAssignment } from '../../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';

import { CreateLearningMaterialDto } from './dto/create-learning-material.dto.js';
import { UpdateLearningMaterialDto } from './dto/update-learning-material.dto.js';
import { LearningMaterialQueryDto } from './dto/learning-material-query.dto.js';

import { LearningMaterialType } from './enums/learning-material-type.enum.js';
import { TrainingModuleStatus } from '../training-modules/enum/training-module-status.enum.js';

import { AuditService } from '../../../shared/audit/audit.service.js';
import { AuditAction } from '../../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../../shared/audit/enums/audit-module.enum.js';

@Injectable()
export class LearningMaterialsService {
  constructor(
    @InjectRepository(LearningMaterial)
    private readonly learningMaterialRepository: Repository<LearningMaterial>,

    @InjectRepository(TrainingModule)
    private readonly trainingModuleRepository: Repository<TrainingModule>,

    @InjectRepository(UserRoleAssignment)
    private readonly userRoleAssignmentRepository: Repository<UserRoleAssignment>,

    @InjectRepository(CohortModuleAssignment)
    private readonly cohortModuleAssignmentRepository: Repository<CohortModuleAssignment>,

    private readonly audit: AuditService,
  ) {}

  // Find and validate the parent training module.
  private async findTrainingModule(
    id: string,
  ): Promise<TrainingModule> {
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

  // Ensure the parent training module is editable.
  private async ensureModuleIsEditable(
    trainingModuleId: string,
  ): Promise<TrainingModule> {
    const trainingModule =
      await this.findTrainingModule(trainingModuleId);

    if (trainingModule.status === TrainingModuleStatus.PUBLISHED) {
      throw new BadRequestException(
        'Unpublish the training module before modifying its learning materials',
      );
    }

    return trainingModule;
  }

  // Retrieve the user's active EmONC role assignments.
  private async getActiveEmoncRoles(
    userId: string,
  ): Promise<string[]> {
    const assignments = await this.userRoleAssignmentRepository
      .createQueryBuilder('assignment')
      .innerJoinAndSelect('assignment.role', 'role')
      .where('assignment.userId = :userId', { userId })
      .andWhere('role.module = :module', { module: 'EMONC' })
      .andWhere('role.isActive = :roleActive', {
        roleActive: true,
      })
      .andWhere('assignment.revokedAt IS NULL')
      .andWhere(
        '(assignment.expiresAt IS NULL OR assignment.expiresAt > CURRENT_TIMESTAMP)',
      )
      .getMany();

    return assignments.map((assignment) => assignment.role.code);
  }

  // Verify that the mentor owns a cohort assigned to this module.
  private async mentorHasModuleAccess(
    userId: string,
    trainingModuleId: string,
  ): Promise<boolean> {
    const assignment = await this.cohortModuleAssignmentRepository
      .createQueryBuilder('moduleAssignment')
      .innerJoin('moduleAssignment.cohort', 'cohort')
      .where(
        'moduleAssignment.trainingModuleId = :trainingModuleId',
        { trainingModuleId },
      )
      .andWhere('cohort.mentorId = :userId', { userId })
      .getOne();

    return Boolean(assignment);
  }

  // Verify that the mentee is an active member of a cohort
  // to which this module has been assigned.
  private async menteeHasModuleAccess(
    userId: string,
    trainingModuleId: string,
  ): Promise<boolean> {
    const assignment = await this.cohortModuleAssignmentRepository
      .createQueryBuilder('moduleAssignment')
      .innerJoin(
        CohortMentee,
        'membership',
        'membership.cohortId = moduleAssignment.cohortId',
      )
      .where(
        'moduleAssignment.trainingModuleId = :trainingModuleId',
        { trainingModuleId },
      )
      .andWhere('membership.menteeId = :userId', { userId })
      .andWhere('membership.status = :activeStatus', {
        activeStatus: 'ACTIVE',
      })
      .getOne();

    return Boolean(assignment);
  }

  // Securely download a learning material.
  async download(
    id: string,
    userId: string,
  ): Promise<StreamableFile> {
    const material = await this.findOne(id);

    if (!material.isActive) {
      throw new NotFoundException(
        'Learning material is not available',
      );
    }

    if (material.type === LearningMaterialType.VIDEO) {
      throw new BadRequestException(
        'Video materials are accessed through their external URL and cannot be downloaded from this endpoint',
      );
    }

    if (!material.fileUrl) {
      throw new NotFoundException(
        'No uploaded file is available for this learning material',
      );
    }

    const roles = await this.getActiveEmoncRoles(userId);

    // Program Lead has access to all active learning materials.
    if (roles.includes('PROGRAM_LEAD')) {
      // Access granted.
    } else if (roles.includes('MENTOR')) {
      const hasAccess = await this.mentorHasModuleAccess(
        userId,
        material.trainingModuleId,
      );

      if (!hasAccess) {
        throw new ForbiddenException(
          'You are not authorized to download this learning material. It has not been assigned to one of your cohorts.',
        );
      }
    } else if (roles.includes('MENTEE')) {
      const hasAccess = await this.menteeHasModuleAccess(
        userId,
        material.trainingModuleId,
      );

      if (!hasAccess) {
        throw new ForbiddenException(
          'You are not authorized to download this learning material. You must be an active member of a cohort assigned to this module.',
        );
      }
    } else {
      throw new ForbiddenException(
        'You do not have an active EmONC role authorized to download learning materials',
      );
    }

    // Resolve the file inside the private upload directory.
    const filename = basename(material.fileUrl);

    if (!filename || filename === '.' || filename === '..') {
      throw new NotFoundException(
        'The learning material file could not be located',
      );
    }

    const filePath = join(
      process.cwd(),
      'uploads',
      'learning-materials',
      filename,
    );

    try {
      await access(filePath);
    } catch {
      throw new NotFoundException(
        'The learning material file could not be found on the server',
      );
    }

    const downloadName = (
      material.fileName || filename
    ).replace(/[\r\n"]/g, '_');

    const stream = createReadStream(filePath);

    return new StreamableFile(stream, {
      type: material.mimeType || 'application/octet-stream',
      disposition: `attachment; filename="${downloadName}"`,
    });
  }

  // Create a learning material.
  // Multiple active materials are allowed in the same module.
  async create(
    createLearningMaterialDto: CreateLearningMaterialDto,
    file?: Express.Multer.File,
    actorUserId?: string | null,
  ): Promise<LearningMaterial> {
    const { trainingModuleId, ...materialData } =
      createLearningMaterialDto;

    const trainingModule =
      await this.ensureModuleIsEditable(trainingModuleId);

    if (materialData.type === LearningMaterialType.VIDEO) {
      if (file) {
        throw new BadRequestException(
          'Video materials must use an external URL',
        );
      }

      if (!materialData.externalUrl) {
        throw new BadRequestException(
          'An external URL is required for video materials',
        );
      }
    } else if (!file) {
      throw new BadRequestException(
        'Upload a file for e-book or slide materials',
      );
    }

    const material = this.learningMaterialRepository.create({
      ...materialData,
      trainingModuleId,
      trainingModule,
      fileUrl: file
        ? `/uploads/learning-materials/${file.filename}`
        : null,
      fileName: file?.originalname ?? null,
      mimeType: file?.mimetype ?? null,
      fileSize: file?.size ?? null,
      externalUrl:
        materialData.type === LearningMaterialType.VIDEO
          ? materialData.externalUrl!
          : null,
      displayOrder: materialData.displayOrder ?? 1,
      isActive: true,
    });

    const saved =
      await this.learningMaterialRepository.save(material);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.CREATED,
      actorUserId: actorUserId ?? null,
      entityType: 'LEARNING_MATERIAL',
      entityId: saved.id,
      description: 'Learning material created',
      metadata: {
        trainingModuleId,
        type: saved.type,
        hasUploadedFile: Boolean(file),
      },
    });

    return saved;
  }

  // Retrieve learning materials belonging to a training module.
  async findAll(
    trainingModuleId: string,
    query: LearningMaterialQueryDto,
  ) {
    await this.findTrainingModule(trainingModuleId);

    const {
      page = 1,
      limit = 10,
      type,
      isActive,
    } = query;

    const queryBuilder = this.learningMaterialRepository
      .createQueryBuilder('material')
      .where('material.trainingModuleId = :trainingModuleId', {
        trainingModuleId,
      });

    if (type) {
      queryBuilder.andWhere('material.type = :type', { type });
    }

    if (isActive !== undefined) {
      queryBuilder.andWhere('material.isActive = :isActive', {
        isActive,
      });
    }

    const [data, total] = await queryBuilder
      .orderBy('material.displayOrder', 'ASC')
      .addOrderBy('material.createdAt', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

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

  // Retrieve one learning material.
  async findOne(id: string): Promise<LearningMaterial> {
    const material = await this.learningMaterialRepository.findOne({
      where: { id },
    });

    if (!material) {
      throw new NotFoundException(
        `Learning material with ID ${id} not found`,
      );
    }

    return material;
  }

  // Update a learning material and optionally replace its file.
  // Activating a material does not deactivate or block other materials.
  async update(
    id: string,
    updateLearningMaterialDto: UpdateLearningMaterialDto,
    file?: Express.Multer.File,
    actorUserId?: string | null,
  ): Promise<LearningMaterial> {
    const material = await this.findOne(id);

    await this.ensureModuleIsEditable(material.trainingModuleId);

    const { trainingModuleId, type, ...updateData } =
      updateLearningMaterialDto;

    if (
      trainingModuleId &&
      trainingModuleId !== material.trainingModuleId
    ) {
      throw new BadRequestException(
        'A learning material cannot be moved to another training module',
      );
    }

    if (type && type !== material.type) {
      throw new BadRequestException(
        'Changing the material type is not allowed. Create a new material instead',
      );
    }

    if (file && material.type === LearningMaterialType.VIDEO) {
      throw new BadRequestException(
        'Video materials must use an external URL, not an uploaded file',
      );
    }

    const oldFileUrl = material.fileUrl;

    const changedKeys = Object.keys(updateData);
    const current = material as unknown as Record<string, unknown>;
    const previousValues: Record<string, unknown> = {};

    for (const key of changedKeys) {
      previousValues[key] = current[key] ?? null;
    }

    Object.assign(material, updateData);

    if (file) {
      material.fileUrl = `/uploads/learning-materials/${file.filename}`;
      material.fileName = file.originalname;
      material.mimeType = file.mimetype;
      material.fileSize = file.size;
    }

    const updatedMaterial =
      await this.learningMaterialRepository.save(material);

    const savedValues =
      updatedMaterial as unknown as Record<string, unknown>;

    const beforeValues: Record<string, unknown> = {};
    const afterValues: Record<string, unknown> = {};

    for (const key of changedKeys) {
      const next = savedValues[key] ?? null;

      if (
        JSON.stringify(previousValues[key]) !== JSON.stringify(next)
      ) {
        beforeValues[key] = previousValues[key];
        afterValues[key] = next;
      }
    }

    if (Object.keys(afterValues).length > 0 || file) {
      await this.audit.recordSafe({
        module: AuditModule.EMONC,
        action: AuditAction.UPDATED,
        actorUserId: actorUserId ?? null,
        entityType: 'LEARNING_MATERIAL',
        entityId: id,
        description: 'Learning material updated',
        beforeValues,
        afterValues,
        metadata: {
          fileReplaced: Boolean(file),
          trainingModuleId: updatedMaterial.trainingModuleId,
        },
      });
    }

    if (file && oldFileUrl) {
      await this.deletePhysicalFile(oldFileUrl);
    }

    return updatedMaterial;
  }

  // Delete physical file from storage.
  private async deletePhysicalFile(
    fileUrl: string | null,
  ): Promise<void> {
    if (!fileUrl) {
      return;
    }

    const filename = basename(fileUrl);

    const filePath = join(
      process.cwd(),
      'uploads',
      'learning-materials',
      filename,
    );

    try {
      await unlink(filePath);
    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        return;
      }

      throw error;
    }
  }

  // Delete a learning material.
  async remove(
    id: string,
    actorUserId?: string | null,
  ): Promise<void> {
    const material = await this.findOne(id);

    await this.ensureModuleIsEditable(material.trainingModuleId);

    const removedModuleId = material.trainingModuleId;
    const removedType = material.type;
    const removedFileUrl = material.fileUrl;

    await this.learningMaterialRepository.remove(material);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.DELETED,
      actorUserId: actorUserId ?? null,
      entityType: 'LEARNING_MATERIAL',
      entityId: id,
      description: 'Learning material deleted',
      metadata: {
        trainingModuleId: removedModuleId,
        type: removedType,
      },
    });

    await this.deletePhysicalFile(removedFileUrl);
  }
}
