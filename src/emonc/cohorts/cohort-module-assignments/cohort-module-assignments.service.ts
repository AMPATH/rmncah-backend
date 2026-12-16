
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { CohortModuleAssignment } from './entities/cohort-module-assignment.entity.js';

import { Cohort } from '../entities/cohort.entity.js';
import { TrainingModule } from '../../modules/training-modules/entities/training-module.entity.js';
import { User } from '../../../shared/users/entities/user.entity.js';

import { TrainingModuleStatus } from '../../modules/training-modules/enum/training-module-status.enum.js';

import { AuditService } from '../../../shared/audit/audit.service.js';
import { AuditAction } from '../../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../../shared/audit/enums/audit-module.enum.js';

import { ProgressService } from '../../progress/progress.service.js';

@Injectable()
export class CohortModuleAssignmentsService {
  constructor(
    @InjectRepository(CohortModuleAssignment)
    private readonly assignmentRepository: Repository<CohortModuleAssignment>,

    @InjectRepository(Cohort)
    private readonly cohortRepository: Repository<Cohort>,

    @InjectRepository(TrainingModule)
    private readonly trainingModuleRepository: Repository<TrainingModule>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    private readonly audit: AuditService,

    private readonly progressService: ProgressService,
  ) {}

  // Retrieve all published training modules with active sections and materials
  async findPublishedModules(): Promise<TrainingModule[]> {
    return this.trainingModuleRepository
      .createQueryBuilder('module')
      .leftJoinAndSelect(
        'module.sections',
        'section',
        'section.isActive = :isActive',
        { isActive: true },
      )
      .leftJoinAndSelect(
        'module.learningMaterials',
        'material',
        'material.isActive = :materialIsActive',
        { materialIsActive: true },
      )
      .where('module.status = :status', {
        status: TrainingModuleStatus.PUBLISHED,
      })
      .orderBy('module.createdAt', 'DESC')
      .addOrderBy('section.displayOrder', 'ASC')
      .getMany();
  }

  // Assign a published training module to a mentor's cohort.
  // Automatically initialize progress for active mentees.
  async assignModule(
    cohortId: string,
    trainingModuleId: string,
    assignedBy: string,
  ): Promise<CohortModuleAssignment> {
    const cohort = await this.cohortRepository.findOne({
      where: { id: cohortId },
    });

    if (!cohort) {
      throw new NotFoundException(
        `Cohort with ID ${cohortId} not found`,
      );
    }


    if (cohort.mentorId !== assignedBy) {
      throw new ForbiddenException(
        'You are not authorized to assign modules to this cohort',
      );
    }

    const trainingModule =
      await this.trainingModuleRepository.findOne({
        where: { id: trainingModuleId },
      });

    if (!trainingModule) {
      throw new NotFoundException(
        `Training module with ID ${trainingModuleId} not found`,
      );
    }

    if (trainingModule.status !== TrainingModuleStatus.PUBLISHED) {
      throw new BadRequestException(
        'Only published training modules can be assigned to cohorts',
      );
    }

    const user = await this.userRepository.findOne({
      where: { id: assignedBy },
    });

    if (!user) {
      throw new NotFoundException(
        `Assigning user with ID ${assignedBy} not found`,
      );
    }

    const existingAssignment =
      await this.assignmentRepository.findOne({
        where: {
          cohortId,
          trainingModuleId,
        },
      });

    if (existingAssignment) {
      throw new ConflictException(
        'This training module is already assigned to this cohort',
      );
    }

    const assignment = this.assignmentRepository.create({
      cohortId,
      trainingModuleId,
      assignedBy,
    });

    const saved = await this.assignmentRepository.save(assignment);

    // Initialize learning progress for all active mentees in the cohort.
    await this.progressService.initializeAssignmentProgress(saved.id);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.CREATED,
      actorUserId: assignedBy,
      entityType: 'COHORT_MODULE_ASSIGNMENT',
      entityId: saved.id,
      description: 'Training module assigned to cohort',
      afterValues: { cohortId, trainingModuleId },
    });

    return saved;
  }

  // Retrieve assigned modules only when the requesting mentor owns the cohort.
  async findByCohort(
    cohortId: string,
    requestingMentorId: string,
  ): Promise<CohortModuleAssignment[]> {
    const cohort = await this.cohortRepository.findOne({
      where: { id: cohortId },
    });

    if (!cohort) {
      throw new NotFoundException(
        `Cohort with ID ${cohortId} not found`,
      );
    }

    if (cohort.mentorId !== requestingMentorId) {
      throw new ForbiddenException(
        'You are not authorized to view modules assigned to this cohort',
      );
    }

    return this.assignmentRepository
      .createQueryBuilder('assignment')
      .leftJoinAndSelect('assignment.trainingModule', 'module')
      .leftJoinAndSelect(
        'module.sections',
        'section',
        'section.isActive = :isActive',
        { isActive: true },
      )
      .leftJoinAndSelect(
        'module.learningMaterials',
        'material',
        'material.isActive = :materialIsActive',
        { materialIsActive: true },
      )
      .leftJoinAndSelect('assignment.assigner', 'assigner')
      .where('assignment.cohortId = :cohortId', { cohortId })
      .orderBy('assignment.assignedAt', 'DESC')
      .addOrderBy('section.displayOrder', 'ASC')
      .getMany();
  }

  // Remove a module assignment from a cohort.
  async removeAssignment(
    cohortId: string,
    assignmentId: string,
    assignedBy: string,
  ): Promise<{ message: string }> {
    const cohort = await this.cohortRepository.findOne({
      where: { id: cohortId },
    });

    if (!cohort) {
      throw new NotFoundException(
        `Cohort with ID ${cohortId} not found`,
      );
    }


    if (cohort.mentorId !== assignedBy) {
      throw new ForbiddenException(
        'You are not authorized to remove modules from this cohort',
      );
    }

    const assignment = await this.assignmentRepository.findOne({
      where: {
        id: assignmentId,
        cohortId,
      },
    });

    if (!assignment) {
      throw new NotFoundException(
        'Module assignment not found for this cohort',
      );
    }

    const removedId = assignment.id;
    const removedModuleId = assignment.trainingModuleId;

    await this.assignmentRepository.remove(assignment);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.DELETED,
      actorUserId: assignedBy,
      entityType: 'COHORT_MODULE_ASSIGNMENT',
      entityId: removedId,
      description: 'Training module removed from cohort',
      beforeValues: {
        cohortId,
        trainingModuleId: removedModuleId,
      },
    });

    return {
      message: 'Training module removed from cohort successfully',
    };
  }
}
