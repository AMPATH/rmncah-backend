import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { Cohort } from './entities/cohort.entity.js';
import { CohortMentee } from './entities/cohort-mentee.entity.js';

import { Facility } from '../../facilities/entities/facility.entity.js';
import { User } from '../../shared/users/entities/user.entity.js';

import { CreateCohortDto } from './dto/create-cohort.dto.js';
import { UpdateCohortDto } from './dto/update-cohort.dto.js';
import { AddMenteeDto } from './dto/add-mentee.dto.js';

import {
  CohortStatus,
  CohortMembershipStatus,
} from './enum/cohorts.enum.js';

import { EmailService } from '../../shared/email/email.service.js';
import { AccountStatus } from '../../shared/users/enum/users.enum.js';
import { SystemModule } from '../../shared/rbac/enum/system-module.enum.js';
import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';

import { AuditService } from '../../shared/audit/audit.service.js';
import { AuditAction } from '../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../shared/audit/enums/audit-module.enum.js';

@Injectable()
export class CohortsService {
  private readonly logger = new Logger(CohortsService.name);

  constructor(
    @InjectRepository(Cohort)
    private readonly cohortRepository: Repository<Cohort>,

    @InjectRepository(CohortMentee)
    private readonly cohortMenteeRepository: Repository<CohortMentee>,

    @InjectRepository(Facility)
    private readonly facilityRepository: Repository<Facility>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    private readonly dataSource: DataSource,

    private readonly emailService: EmailService,

    private readonly audit: AuditService,
  ) {}

  // CONFIRM THE COHORT BELONGS TO THE MENTOR
  async assertOwner(cohortId: string, mentorId: string): Promise<void> {
    const owns = await this.cohortRepository.exists({
      where: { id: cohortId, mentorId },
    });

    if (!owns) {
      throw new ForbiddenException('You are not the mentor of this cohort');
    }
  }

  // GET THE LOGGED-IN MENTOR'S COHORTS
  async findMine(mentorId: string): Promise<Cohort[]> {
    return this.cohortRepository.find({
      where: { mentorId },
      relations: {
        facility: true,
        memberships: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }

  // CREATE COHORT
  async create(dto: CreateCohortDto): Promise<Cohort> {
    const facility = await this.facilityRepository.findOne({
      where: { id: dto.facilityId },
    });

    if (!facility) {
      throw new NotFoundException('Facility not found');
    }

    const mentor = await this.userRepository.findOne({
      where: { id: dto.mentorId },
    });

    if (!mentor) {
      throw new NotFoundException('Mentor not found');
    }

    if (!dto.startDate || !dto.endDate) {
      throw new BadRequestException(
        'Start date and end date are required',
      );
    }

    if (dto.endDate < dto.startDate) {
      throw new BadRequestException(
        'End date cannot be earlier than start date',
      );
    }

    const cohort = this.cohortRepository.create({
      name: dto.name,
      description: dto.description ?? null,
      facilityId: dto.facilityId,
      mentorId: dto.mentorId,
      startDate: dto.startDate,
      endDate: dto.endDate,
      status: CohortStatus.DRAFT,
    });

    const saved = await this.cohortRepository.save(cohort);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.CREATED,
      actorUserId: dto.mentorId,
      entityType: 'COHORT',
      entityId: saved.id,
      description: 'Cohort created',
      afterValues: {
        name: saved.name,
        facilityId: saved.facilityId,
        mentorId: saved.mentorId,
        status: saved.status,
      },
    });

    return saved;
  }

  // GET ALL COHORTS
  async findAll(): Promise<Cohort[]> {
    return this.cohortRepository.find({
      relations: {
        facility: true,
        mentor: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }

  // GET ONE COHORT
  async findOne(id: string): Promise<Cohort> {
    const cohort = await this.cohortRepository.findOne({
      where: { id },
      relations: {
        facility: true,
        mentor: true,
        memberships: {
          mentee: true,
        },
      },
    });

    if (!cohort) {
      throw new NotFoundException(
        `Cohort with ID ${id} not found`,
      );
    }

    return cohort;
  }

  // UPDATE COHORT DETAILS
  async update(
    id: string,
    dto: UpdateCohortDto,
    actorUserId?: string | null,
  ): Promise<Cohort> {
    const cohort = await this.findOne(id);

    const previous: Record<string, unknown> = {
      name: cohort.name,
      description: cohort.description,
      facilityId: cohort.facilityId,
      mentorId: cohort.mentorId,
      startDate: cohort.startDate,
      endDate: cohort.endDate,
    };

    if (dto.facilityId && dto.facilityId !== cohort.facilityId) {
      const facility = await this.facilityRepository.findOne({
        where: { id: dto.facilityId },
      });

      if (!facility) {
        throw new NotFoundException('Facility not found');
      }

      cohort.facilityId = dto.facilityId;
    }

    // A mentor can only be changed while the cohort is a draft.
    if (dto.mentorId && dto.mentorId !== cohort.mentorId) {
      if (cohort.status !== CohortStatus.DRAFT) {
        throw new BadRequestException(
          'The mentor cannot be changed after the cohort has been activated',
        );
      }

      const mentor = await this.userRepository.findOne({
        where: { id: dto.mentorId },
      });

      if (!mentor) {
        throw new NotFoundException('Mentor not found');
      }

      cohort.mentorId = dto.mentorId;
    }

    if (dto.startDate !== undefined && dto.startDate !== null) {
      cohort.startDate = dto.startDate;
    }

    if (dto.endDate !== undefined && dto.endDate !== null) {
      cohort.endDate = dto.endDate;
    }

    if (cohort.endDate < cohort.startDate) {
      throw new BadRequestException(
        'End date cannot be earlier than start date',
      );
    }

    if (dto.name !== undefined) {
      cohort.name = dto.name;
    }

    if (dto.description !== undefined) {
      cohort.description = dto.description;
    }

    const saved = await this.cohortRepository.save(cohort);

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
        actorUserId: actorUserId ?? null,
        entityType: 'COHORT',
        entityId: id,
        description: 'Cohort updated',
        beforeValues,
        afterValues,
      });
    }

    return saved;
  }

  // UPDATE COHORT STATUS
  async updateStatus(
    id: string,
    newStatus: CohortStatus,
    actorUserId?: string | null,
  ): Promise<Cohort> {
    const cohort = await this.findOne(id);

    if (
      cohort.status === CohortStatus.COMPLETED ||
      cohort.status === CohortStatus.CANCELLED
    ) {
      throw new BadRequestException(
        `Cannot change the status of a ${cohort.status} cohort`,
      );
    }

    if (cohort.status === newStatus) {
      throw new BadRequestException(
        `The cohort is already ${newStatus}`,
      );
    }

    if (
      cohort.status === CohortStatus.DRAFT &&
      newStatus !== CohortStatus.ACTIVE &&
      newStatus !== CohortStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'A draft cohort can only be activated or cancelled',
      );
    }

    if (
      cohort.status === CohortStatus.ACTIVE &&
      newStatus !== CohortStatus.COMPLETED &&
      newStatus !== CohortStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'An active cohort can only be completed or cancelled',
      );
    }

    const previousStatus = cohort.status;

    cohort.status = newStatus;

    const saved = await this.cohortRepository.save(cohort);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: actorUserId ?? null,
      entityType: 'COHORT',
      entityId: id,
      description: 'Cohort status changed',
      beforeValues: { status: previousStatus },
      afterValues: { status: saved.status },
    });

    return saved;
  }

  // ADD MENTEE TO COHORT
  async addMentee(
    cohortId: string,
    dto: AddMenteeDto,
    mentorId: string,
  ): Promise<CohortMentee> {
    const result = await this.dataSource.transaction(async (manager) => {
      // Lock the mentee row.
      const mentee = await manager.findOne(User, {
        where: { id: dto.menteeId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!mentee) {
        throw new NotFoundException('Mentee not found');
      }

      // Find and lock the destination cohort.
      const cohort = await manager.findOne(Cohort, {
        where: { id: cohortId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!cohort) {
        throw new NotFoundException('Cohort not found');
      }

      if (cohort.mentorId !== mentorId) {
        throw new ForbiddenException('You are not the mentor of this cohort');
      }

      if (
        cohort.status !== CohortStatus.DRAFT &&
        cohort.status !== CohortStatus.ACTIVE
      ) {
        throw new BadRequestException(
          'Mentees can only be assigned to draft or active cohorts',
        );
      }

      if (mentee.status !== AccountStatus.ACTIVE) {
        throw new BadRequestException('The mentee account is not active');
      }

      // The user must hold an active EmONC MENTEE role.
      const now = new Date();

      const menteeRoles = await manager
        .getRepository(UserRoleAssignment)
        .createQueryBuilder('ra')
        .innerJoin('ra.role', 'role')
        .innerJoin('ra.organizationAssignment', 'org')
        .where('ra.userId = :menteeId', { menteeId: mentee.id })
        .andWhere('org.userId = :menteeId')
        .andWhere('role.code = :code', { code: 'MENTEE' })
        .andWhere('role.module = :module', { module: SystemModule.EMONC })
        .andWhere('role.isActive = :active', { active: true })
        .andWhere('ra.revokedAt IS NULL')
        .andWhere('(ra.expiresAt IS NULL OR ra.expiresAt > :now)', { now })
        .andWhere('org.startDate <= :now')
        .andWhere('org.endDate IS NULL')
        .getCount();

      if (menteeRoles === 0) {
        throw new BadRequestException('The user is not an active EmONC mentee');
      }

      // Prevent assignment when an active or paused membership exists.
      const existingMembership = await manager.findOne(CohortMentee, {
        where: [
          { menteeId: mentee.id, status: CohortMembershipStatus.ACTIVE },
          { menteeId: mentee.id, status: CohortMembershipStatus.PAUSED },
        ],
      });

      if (existingMembership) {
        throw new BadRequestException(
          'This mentee already has an active or paused cohort membership',
        );
      }

      const membership = manager.create(CohortMentee, {
        cohortId: cohort.id,
        menteeId: mentee.id,
        status: CohortMembershipStatus.ACTIVE,
      });

      const saved = await manager.save(CohortMentee, membership);

      // Commits or rolls back together with the membership.
      await this.audit.record(
        {
          module: AuditModule.EMONC,
          action: AuditAction.CREATED,
          actorUserId: mentorId,
          entityType: 'COHORT_MENTEE',
          entityId: saved.id,
          description: 'Mentee added to cohort',
          afterValues: {
            cohortId: cohort.id,
            menteeId: mentee.id,
            status: saved.status,
          },
        },
        manager,
      );

      return { saved, mentee, cohortName: cohort.name };
    });

    // Send only after the membership has been committed.
    await this.sendAddedToCohortEmail(result.mentee, result.cohortName);

    return result.saved;
  }

  // EMAIL THE MENTEE
  private async sendAddedToCohortEmail(
    mentee: User,
    cohortName: string,
  ): Promise<void> {
    const escape = (value: string) =>
      value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

    const fullName = `${mentee.firstName} ${mentee.lastName}`;

    try {
      await this.emailService.sendEmail({
        to: mentee.email,
        subject: 'You have been added to a cohort',
        text: [
          `Hello ${fullName},`,
          '',
          `You have been added to the cohort "${cohortName}".`,
          'Log in to the RMNCAH System to view it.',
        ].join('\n'),
        html: `
          <p>Hello ${escape(fullName)},</p>
          <p>You have been added to the cohort <strong>${escape(cohortName)}</strong>.</p>
          <p>Log in to the RMNCAH System to view it.</p>
        `,
      });
    } catch (error) {
      // The mentee is already added, so the request must not fail.
      this.logger.error(
        `Cohort email failed for user ${mentee.id}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // GET MENTEES IN A SPECIFIC COHORT
  async findCohortMentees(
    cohortId: string,
  ): Promise<CohortMentee[]> {
    const cohort = await this.cohortRepository.findOne({
      where: { id: cohortId },
    });

    if (!cohort) {
      throw new NotFoundException('Cohort not found');
    }

    return this.cohortMenteeRepository.find({
      where: {
        cohortId,
        status: CohortMembershipStatus.ACTIVE,
      },
      relations: {
        mentee: true,
      },
      order: {
        assignedAt: 'DESC',
      },
    });
  }

  // GET A MENTEE'S COHORT MEMBERSHIP HISTORY
  async findMenteeMembershipHistory(
    menteeId: string,
  ): Promise<CohortMentee[]> {
    const mentee = await this.userRepository.findOne({
      where: { id: menteeId },
    });

    if (!mentee) {
      throw new NotFoundException('Mentee not found');
    }

    return this.cohortMenteeRepository.find({
      where: {
        menteeId,
      },
      relations: {
        cohort: {
          facility: true,
          mentor: true,
        },
      },
      order: {
        assignedAt: 'DESC',
      },
    });
  }

  // PAUSE A MENTEE'S MEMBERSHIP
  async pauseMentee(
    cohortId: string,
    menteeId: string,
    actorUserId?: string | null,
  ): Promise<CohortMentee> {
    const membership = await this.cohortMenteeRepository.findOne({
      where: {
        cohortId,
        menteeId,
        status: CohortMembershipStatus.ACTIVE,
      },
    });

    if (!membership) {
      throw new NotFoundException(
        'Active mentee membership not found in this cohort',
      );
    }

    membership.status = CohortMembershipStatus.PAUSED;
    membership.pausedAt = new Date();

    const saved = await this.cohortMenteeRepository.save(membership);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: actorUserId ?? null,
      entityType: 'COHORT_MENTEE',
      entityId: saved.id,
      description: 'Mentee membership paused',
      beforeValues: { status: CohortMembershipStatus.ACTIVE },
      afterValues: { cohortId, menteeId, status: saved.status },
    });

    return saved;
  }

  // RESUME A MENTEE'S MEMBERSHIP
  async resumeMentee(
    cohortId: string,
    menteeId: string,
    actorUserId?: string | null,
  ): Promise<CohortMentee> {
    const membership = await this.cohortMenteeRepository.findOne({
      where: {
        cohortId,
        menteeId,
        status: CohortMembershipStatus.PAUSED,
      },
    });

    if (!membership) {
      throw new NotFoundException(
        'Paused mentee membership not found in this cohort',
      );
    }

    membership.status = CohortMembershipStatus.ACTIVE;
    membership.resumedAt = new Date();

    const saved = await this.cohortMenteeRepository.save(membership);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: actorUserId ?? null,
      entityType: 'COHORT_MENTEE',
      entityId: saved.id,
      description: 'Mentee membership resumed',
      beforeValues: { status: CohortMembershipStatus.PAUSED },
      afterValues: { cohortId, menteeId, status: saved.status },
    });

    return saved;
  }

  // REMOVE A MENTEE FROM A COHORT
  async removeMentee(
    cohortId: string,
    menteeId: string,
    actorUserId?: string | null,
  ): Promise<CohortMentee> {
    const membership = await this.cohortMenteeRepository.findOne({
      where: [
        {
          cohortId,
          menteeId,
          status: CohortMembershipStatus.ACTIVE,
        },
        {
          cohortId,
          menteeId,
          status: CohortMembershipStatus.PAUSED,
        },
      ],
    });

    if (!membership) {
      throw new NotFoundException(
        'Active or paused mentee membership not found in this cohort',
      );
    }

    const previousStatus = membership.status;

    membership.status = CohortMembershipStatus.REMOVED;
    membership.removedAt = new Date();

    const saved = await this.cohortMenteeRepository.save(membership);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: actorUserId ?? null,
      entityType: 'COHORT_MENTEE',
      entityId: saved.id,
      description: 'Mentee removed from cohort',
      beforeValues: { status: previousStatus },
      afterValues: { cohortId, menteeId, status: saved.status },
    });

    return saved;
  }
  //cohort completion
}