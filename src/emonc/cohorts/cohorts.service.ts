
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';

import { Cohort } from './entities/cohort.entity.js';
import { CohortMentee } from './entities/cohort-mentee.entity.js';
import { CohortTransferRequest } from './entities/cohort-transfer-request.entity.js';
import { CohortModuleAssignment } from './cohort-module-assignments/entities/cohort-module-assignment.entity.js';

import { Facility } from '../../facilities/entities/facility.entity.js';
import { User } from '../../shared/users/entities/user.entity.js';

import { CreateCohortDto } from './dto/create-cohort.dto.js';
import { UpdateCohortDto } from './dto/update-cohort.dto.js';
import { AddMenteeDto } from './dto/add-mentee.dto.js';
import { CreateTransferRequestDto } from './dto/create-transfer-request.dto.js';
import { ReviewTransferRequestDto } from './dto/review-transfer-request.dto.js';

import {
  CohortStatus,
  CohortMembershipStatus,
  CohortTransferRequestStatus,
} from './enum/cohorts.enum.js';

import { Progress } from '../progress/entities/progress.entity.js';
import { ProgressService } from '../progress/progress.service.js';

import { AccountStatus } from '../../shared/users/enum/users.enum.js';
import { SystemModule } from '../../shared/rbac/enum/system-module.enum.js';
import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';

import { AuditService } from '../../shared/audit/audit.service.js';
import { AuditAction } from '../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../shared/audit/enums/audit-module.enum.js';

import { NotificationsService } from '../notifications/notifications.service.js';
import { NotificationType } from '../notifications/enums/notification-type.enum.js';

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

    @InjectRepository(CohortTransferRequest)
    private readonly transferRequestRepository: Repository<CohortTransferRequest>,

    private readonly dataSource: DataSource,

    private readonly notificationsService: NotificationsService,

    private readonly audit: AuditService,

    private readonly progressService: ProgressService,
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
      throw new NotFoundException(`Cohort with ID ${id} not found`);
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

  // SEND A COHORT-ADDED NOTIFICATION TO A MENTEE
  private async notifyMenteeAddedToCohort(
    mentee: User,
    cohortId: string,
    cohortName: string,
    membershipId: string,
  ): Promise<void> {
    try {
      await this.notificationsService.createNotification(
        {
          recipientId: mentee.id,
          type: NotificationType.MENTEE_ADDED_TO_COHORT,
          title: 'You have been added to a cohort',
          message: `Hello ${mentee.firstName} ${mentee.lastName}, you have been added to the cohort "${cohortName}".`,
          entityType: 'COHORT',
          entityId: cohortId,
          actionUrl: '/emonc/mentee/cohorts',
        },
        {
          sendEmail: true,
          dedupeKey: `cohort-mentee-added:${membershipId}`,
        },
      );
    } catch (error) {
      this.logger.error(
        `Notification creation failed for mentee ${mentee.id} in cohort ${cohortId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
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
      throw new BadRequestException(`The cohort is already ${newStatus}`);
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

    // Notify active mentees when a draft cohort becomes active.
    // This happens only after the status update has been saved.
    if (
      previousStatus === CohortStatus.DRAFT &&
      saved.status === CohortStatus.ACTIVE
    ) {
      try {
        const memberships = await this.cohortMenteeRepository.find({
          where: {
            cohortId: saved.id,
            status: CohortMembershipStatus.ACTIVE,
          },
          relations: {
            mentee: true,
          },
        });

        for (const membership of memberships) {
          if (
            membership.status !== CohortMembershipStatus.ACTIVE ||
            !membership.mentee
          ) {
            continue;
          }

          await this.notifyMenteeAddedToCohort(
            membership.mentee,
            saved.id,
            saved.name,
            membership.id,
          );
        }
      } catch (error) {
        this.logger.error(
          `Failed to retrieve mentees for activation notifications in cohort ${saved.id}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }

    return saved;
  }

  // ADD MENTEE TO COHORT
  async addMentee(
    cohortId: string,
    dto: AddMenteeDto,
    mentorId: string,
  ): Promise<CohortMentee> {
    const result = await this.dataSource.transaction(async (manager) => {
      const mentee = await manager.findOne(User, {
        where: { id: dto.menteeId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!mentee) {
        throw new NotFoundException('Mentee not found');
      }

      const cohort = await manager.findOne(Cohort, {
        where: { id: cohortId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!cohort) {
        throw new NotFoundException('Cohort not found');
      }

      if (cohort.mentorId !== mentorId) {
        throw new ForbiddenException(
          'You are not the mentor of this cohort',
        );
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
        .andWhere('org.userId = :menteeId', { menteeId: mentee.id })
        .andWhere('role.code = :code', { code: 'MENTEE' })
        .andWhere('role.module = :module', {
          module: SystemModule.EMONC,
        })
        .andWhere('role.isActive = :active', { active: true })
        .andWhere('ra.revokedAt IS NULL')
        .andWhere('(ra.expiresAt IS NULL OR ra.expiresAt > :now)', {
          now,
        })
        .andWhere('org.startDate <= :now', { now })
        .andWhere('org.endDate IS NULL')
        .getCount();

      if (menteeRoles === 0) {
        throw new BadRequestException(
          'The user is not an active EmONC mentee',
        );
      }

      const existingMembership = await manager.findOne(CohortMentee, {
        where: [
          {
            menteeId: mentee.id,
            status: CohortMembershipStatus.ACTIVE,
          },
          {
            menteeId: mentee.id,
            status: CohortMembershipStatus.PAUSED,
          },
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

      // Initialize progress for all modules already assigned to this cohort.
      // This is in the same transaction as membership creation.
      const assignments = await manager
        .getRepository(CohortModuleAssignment)
        .find({
          where: { cohortId: cohort.id },
        });

      for (const assignment of assignments) {
        await this.progressService.initializeMenteeAssignmentProgress(
          mentee.id,
          assignment.id,
          manager,
        );
      }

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

      return {
        saved,
        mentee,
        cohortName: cohort.name,
        cohortId: cohort.id,
        cohortStatus: cohort.status,
      };
    });

    // Notify immediately only when the cohort is already active.
    // Draft cohort mentees are notified when the cohort is activated.
    if (result.cohortStatus === CohortStatus.ACTIVE) {
      await this.notifyMenteeAddedToCohort(
        result.mentee,
        result.cohortId,
        result.cohortName,
        result.saved.id,
      );
    }

    return result.saved;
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
      where: { menteeId },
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
    const saved = await this.dataSource.transaction(async (manager) => {
      const membership = await manager.findOne(CohortMentee, {
        where: {
          cohortId,
          menteeId,
          status: CohortMembershipStatus.PAUSED,
        },
        lock: { mode: 'pessimistic_write' },
      });

      if (!membership) {
        throw new NotFoundException(
          'Paused mentee membership not found in this cohort',
        );
      }

      membership.status = CohortMembershipStatus.ACTIVE;
      membership.resumedAt = new Date();

      const resumedMembership = await manager.save(
        CohortMentee,
        membership,
      );

      // Restore any missing progress rows without resetting existing progress.
      const assignments = await manager
        .getRepository(CohortModuleAssignment)
        .find({
          where: { cohortId },
        });

      for (const assignment of assignments) {
        await this.progressService.initializeMenteeAssignmentProgress(
          menteeId,
          assignment.id,
          manager,
        );
      }

      return resumedMembership;
    });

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

  // MENTEE REQUESTS A TRANSFER TO ANOTHER MENTOR
  async createTransferRequest(
    menteeId: string,
    dto: CreateTransferRequestDto,
  ): Promise<CohortTransferRequest> {
    const activeMemberships = await this.cohortMenteeRepository.find({
      where: {
        menteeId,
        status: CohortMembershipStatus.ACTIVE,
      },
      relations: {
        cohort: {
          facility: {
            subCounty: true,
          },
        },
      },
    });

    if (activeMemberships.length !== 1) {
      throw new BadRequestException(
        'You must have exactly one active cohort membership to request a transfer',
      );
    }

    const pending = await this.transferRequestRepository.findOne({
      where: {
        menteeId,
        status: CohortTransferRequestStatus.PENDING,
      },
    });

    if (pending) {
      throw new BadRequestException(
        'You already have a pending transfer request',
      );
    }

    const membership = activeMemberships[0];

    if (!membership) {
      throw new BadRequestException('Active cohort membership not found');
    }

    const request = this.transferRequestRepository.create({
      menteeId,
      currentCohortId: membership.cohortId,
      requestedCohortId: null,
      approvedCohortId: null,
      reason: dto.reason,
      description: dto.description,
      status: CohortTransferRequestStatus.PENDING,
    });

    const saved = await this.transferRequestRepository.save(request);

    // Notifications are best-effort and must not prevent request creation.
    await this.notifyTransferRequested(saved.id);

    return saved;
  }

  // GET THE LOGGED-IN MENTEE'S TRANSFER REQUESTS
  async findMyTransferRequests(
    menteeId: string,
  ): Promise<CohortTransferRequest[]> {
    return this.transferRequestRepository.find({
      where: { menteeId },
      relations: {
        currentCohort: {
          mentor: true,
          facility: true,
        },
        approvedCohort: {
          mentor: true,
          facility: true,
        },
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }

  // GET PENDING TRANSFER REQUESTS FROM THE REVIEWER'S COUNTY
  async findCountyTransferRequests(
    reviewerId: string,
  ): Promise<CohortTransferRequest[]> {
    const countyId = await this.assertActiveCountyReviewer(reviewerId);

    return this.transferRequestRepository
      .createQueryBuilder('request')
      .innerJoinAndSelect('request.mentee', 'mentee')
      .innerJoinAndSelect('request.currentCohort', 'currentCohort')
      .innerJoinAndSelect('currentCohort.mentor', 'mentor')
      .innerJoinAndSelect('currentCohort.facility', 'facility')
      .innerJoin('facility.subCounty', 'subCounty')
      .where('request.status = :status', {
        status: CohortTransferRequestStatus.PENDING,
      })
      .andWhere('subCounty.countyId = :countyId', { countyId })
      .orderBy('request.createdAt', 'ASC')
      .getMany();
  }

  // VERIFY AN ACTIVE COUNTY MENTOR RH ASSIGNMENT
  private async assertActiveCountyReviewer(
    reviewerId: string,
  ): Promise<string> {
    const now = new Date();

    const assignment = await this.dataSource
      .getRepository(UserRoleAssignment)
      .createQueryBuilder('ra')
      .innerJoin('ra.role', 'role')
      .innerJoin('ra.organizationAssignment', 'org')
      .where('ra.userId = :reviewerId', { reviewerId })
      .andWhere('role.code = :code', {
        code: 'COUNTY_MENTOR_RH',
      })
      .andWhere('role.module = :module', {
        module: SystemModule.EMONC,
      })
      .andWhere('role.isActive = :active', { active: true })
      .andWhere('ra.revokedAt IS NULL')
      .andWhere('(ra.expiresAt IS NULL OR ra.expiresAt > :now)', {
        now,
      })
      .andWhere('org.level = :level', { level: 'COUNTY' })
      .andWhere('org.endDate IS NULL')
      .andWhere('org.startDate <= :now', { now })
      .select('org.countyId', 'countyId')
      .getRawOne<{ countyId: string }>();

    if (!assignment?.countyId) {
      throw new ForbiddenException(
        'An active County Mentor RH county assignment is required',
      );
    }

    return assignment.countyId;
  }

  // APPROVE OR REJECT A MENTEE TRANSFER REQUEST
  async reviewTransferRequest(
    requestId: string,
    reviewerId: string,
    dto: ReviewTransferRequestDto,
  ): Promise<CohortTransferRequest> {
    const countyId = await this.assertActiveCountyReviewer(reviewerId);

    const reviewed = await this.dataSource.transaction(async (manager) => {
      const request = await manager.findOne(CohortTransferRequest, {
        where: { id: requestId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!request) {
        throw new NotFoundException('Transfer request not found');
      }

      if (request.status !== CohortTransferRequestStatus.PENDING) {
        throw new BadRequestException(
          'This transfer request has already been reviewed',
        );
      }

      // Lock the mentee to serialize membership changes for this account.
      const mentee = await manager.findOne(User, {
        where: { id: request.menteeId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!mentee) {
        throw new NotFoundException('Mentee not found');
      }

      const current = await manager.findOne(Cohort, {
        where: { id: request.currentCohortId },
        relations: {
          facility: {
            subCounty: true,
          },
          mentor: true,
        },
      });

      if (!current) {
        throw new NotFoundException('Current cohort not found');
      }

      if (current.facility?.subCounty?.countyId !== countyId) {
        throw new ForbiddenException(
          'You can only review requests from your assigned county',
        );
      }

      // REJECT TRANSFER
      if (dto.status === CohortTransferRequestStatus.REJECTED) {
        request.status = CohortTransferRequestStatus.REJECTED;
        request.reviewedById = reviewerId;
        request.reviewedAt = new Date();
        request.reviewComments = dto.reviewComments ?? null;

        return manager.save(CohortTransferRequest, request);
      }

      // APPROVE TRANSFER
      if (!dto.approvedCohortId) {
        throw new BadRequestException(
          'Select a destination cohort when approving a transfer',
        );
      }

      if (mentee.status !== AccountStatus.ACTIVE) {
        throw new BadRequestException(
          'The mentee account is not active',
        );
      }

      const destination = await manager.findOne(Cohort, {
        where: { id: dto.approvedCohortId },
        relations: {
          facility: {
            subCounty: true,
          },
          mentor: true,
        },
        lock: { mode: 'pessimistic_write' },
      });

      if (!destination) {
        throw new NotFoundException('Destination cohort not found');
      }

      if (destination.facilityId !== current.facilityId) {
        throw new BadRequestException(
          'Transfers are only allowed to another mentor cohort at the same facility',
        );
      }

      if (destination.mentorId === current.mentorId) {
        throw new BadRequestException(
          'Choose a cohort managed by another mentor',
        );
      }

      if (
        destination.status !== CohortStatus.DRAFT &&
        destination.status !== CohortStatus.ACTIVE
      ) {
        throw new BadRequestException(
          'Destination cohort must be draft or active',
        );
      }

      // Lock the mentee's current active membership.
      const oldMembership = await manager.findOne(CohortMentee, {
        where: {
          cohortId: current.id,
          menteeId: request.menteeId,
          status: CohortMembershipStatus.ACTIVE,
        },
        lock: { mode: 'pessimistic_write' },
      });

      if (!oldMembership) {
        throw new BadRequestException(
          'The mentee no longer has an active membership in the current cohort',
        );
      }

      // Load assignments from both cohorts.
      const oldAssignments = await manager
        .getRepository(CohortModuleAssignment)
        .find({
          where: { cohortId: current.id },
        });

      const newAssignments = await manager
        .getRepository(CohortModuleAssignment)
        .find({
          where: { cohortId: destination.id },
        });

      const destinationByModule = new Map(
        newAssignments.map((assignment) => [
          assignment.trainingModuleId,
          assignment,
        ]),
      );

      const oldAssignmentIds = oldAssignments.map(
        (assignment) => assignment.id,
      );

      // Lock existing progress records before remapping their assignments.
      const menteeProgress =
        oldAssignmentIds.length > 0
          ? await manager.getRepository(Progress).find({
              where: {
                menteeId: request.menteeId,
                assignmentId: In(oldAssignmentIds),
              },
              lock: { mode: 'pessimistic_write' },
            })
          : [];

      const oldAssignmentById = new Map(
        oldAssignments.map((assignment) => [
          assignment.id,
          assignment,
        ]),
      );

      // Every module with an existing progress record must exist
      // in the destination cohort.
      const missingModules = menteeProgress.filter((progress) => {
        const oldAssignment = oldAssignmentById.get(
          progress.assignmentId,
        );

        return (
          !oldAssignment ||
          !destinationByModule.has(oldAssignment.trainingModuleId)
        );
      });

      if (missingModules.length > 0) {
        throw new BadRequestException(
          'The destination cohort must have assignments for all modules the mentee has already started. Assign the same modules before approving the transfer.',
        );
      }

      // Validate all destination conflicts before changing any progress.
      const progressRemapping: Array<{
        progress: Progress;
        destinationAssignment: CohortModuleAssignment;
      }> = [];

      for (const progress of menteeProgress) {
        const oldAssignment = oldAssignmentById.get(
          progress.assignmentId,
        );

        if (!oldAssignment) {
          throw new BadRequestException(
            'Could not identify an existing module assignment for the mentee progress record',
          );
        }

        const destinationAssignment = destinationByModule.get(
          oldAssignment.trainingModuleId,
        );

        if (!destinationAssignment) {
          throw new BadRequestException(
            'A matching destination module assignment was not found',
          );
        }

        const conflictingProgress = await manager
          .getRepository(Progress)
          .findOne({
            where: {
              menteeId: request.menteeId,
              assignmentId: destinationAssignment.id,
            },
            lock: { mode: 'pessimistic_write' },
          });

        if (
          conflictingProgress &&
          conflictingProgress.id !== progress.id
        ) {
          throw new BadRequestException(
            'The destination cohort already has a separate progress record for one of the mentee modules. Manual reconciliation is required before transfer.',
          );
        }

        progressRemapping.push({
          progress,
          destinationAssignment,
        });
      }

      // Remap existing progress only after all conflicts are validated.
      // Child progress remains linked through progressId.
      for (const {
        progress,
        destinationAssignment,
      } of progressRemapping) {
        progress.assignmentId = destinationAssignment.id;
        await manager.save(Progress, progress);
      }

      // Prevent duplicate active or paused membership in the destination.
      const duplicateMembership = await manager.findOne(CohortMentee, {
        where: {
          cohortId: destination.id,
          menteeId: request.menteeId,
        },
      });

      if (
        duplicateMembership &&
        (
          duplicateMembership.status === CohortMembershipStatus.ACTIVE ||
          duplicateMembership.status === CohortMembershipStatus.PAUSED
        )
      ) {
        throw new BadRequestException(
          'The mentee already belongs to the destination cohort',
        );
      }

      // Close the old membership.
      oldMembership.status = CohortMembershipStatus.TRANSFERRED;
      oldMembership.removedAt = new Date();

      await manager.save(CohortMentee, oldMembership);

      // Create the new active membership.
      const newMembership = manager.create(CohortMentee, {
        cohortId: destination.id,
        menteeId: request.menteeId,
        status: CohortMembershipStatus.ACTIVE,
      });

      await manager.save(CohortMentee, newMembership);

      // Initialize every destination assignment.
      // Existing progress is preserved; only missing parent, section,
      // and learning-material records are created.
      for (const assignment of newAssignments) {
        await this.progressService.initializeMenteeAssignmentProgress(
          request.menteeId,
          assignment.id,
          manager,
        );
      }

      // Complete the transfer request.
      request.status = CohortTransferRequestStatus.APPROVED;
      request.approvedCohortId = destination.id;
      request.reviewedById = reviewerId;
      request.reviewedAt = new Date();
      request.reviewComments = dto.reviewComments ?? null;

      return manager.save(CohortTransferRequest, request);
    });

    // Notify only after the transaction commits successfully.
    await this.notifyTransferReviewed(reviewed.id);

    return reviewed;
  }

  // Find active County Mentor RH users assigned to the mentee's county.
  private async findCountyMentorIds(countyId: string): Promise<string[]> {
    const now = new Date();

    const rows = await this.dataSource
      .getRepository(UserRoleAssignment)
      .createQueryBuilder('ra')
      .innerJoin('ra.role', 'role')
      .innerJoin('ra.organizationAssignment', 'org')
      .where('role.code = :code', { code: 'COUNTY_MENTOR_RH' })
      .andWhere('role.module = :module', { module: SystemModule.EMONC })
      .andWhere('role.isActive = :active', { active: true })
      .andWhere('ra.revokedAt IS NULL')
      .andWhere('(ra.expiresAt IS NULL OR ra.expiresAt > :now)', { now })
      .andWhere('org.level = :level', { level: 'COUNTY' })
      .andWhere('org.countyId = :countyId', { countyId })
      .andWhere('org.endDate IS NULL')
      .andWhere('org.startDate <= :now', { now })
      .select('DISTINCT ra.userId', 'userId')
      .getRawMany<{ userId: string }>();

    return rows.map((row) => row.userId);
  }

  private async loadTransferRequest(
    requestId: string,
  ): Promise<CohortTransferRequest | null> {
    return this.transferRequestRepository.findOne({
      where: { id: requestId },
      relations: {
        mentee: true,
        currentCohort: {
          mentor: true,
          facility: { subCounty: true },
        },
        approvedCohort: { mentor: true },
      },
    });
  }

  // Send to each recipient independently so one failed email does not block others.
  private async notifyTransferRecipients(
    recipientIds: string[],
    notification: {
      type: NotificationType;
      title: string;
      message: string;
      entityType: string;
      entityId: string;
      actionUrl: string;
    },
    dedupeKey: string,
  ): Promise<void> {
    for (const recipientId of [...new Set(recipientIds)].filter(Boolean)) {
      try {
        await this.notificationsService.createNotification(
          { recipientId, ...notification },
          {
            sendEmail: true,
            dedupeKey: `${dedupeKey}:${recipientId}`,
          },
        );
      } catch (error) {
        this.logger.error(
          `Transfer notification failed for recipient ${recipientId}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  // Notify County Mentor RH and the current mentor when a request is submitted.
  private async notifyTransferRequested(requestId: string): Promise<void> {
    try {
      const request = await this.loadTransferRequest(requestId);
      if (!request?.mentee || !request.currentCohort) return;

      const menteeName = `${request.mentee.firstName} ${request.mentee.lastName}`;
      const cohort = request.currentCohort;
      const facilityName = cohort.facility?.name ?? 'their facility';
      const countyId = cohort.facility?.subCounty?.countyId;
      const countyMentorIds = countyId
        ? await this.findCountyMentorIds(countyId)
        : [];

      if (countyMentorIds.length > 0) {
        await this.notifyTransferRecipients(
          countyMentorIds,
          {
            type: NotificationType.TRANSFER_REQUEST_SUBMITTED,
            title: 'Mentor change request to review',
            message: `${menteeName} in the cohort "${cohort.name}" at ${facilityName} has asked to move to another mentor. Review the request on the Mentees page.`,
            entityType: 'COHORT_TRANSFER_REQUEST',
            entityId: request.id,
            actionUrl: '/emonc/county-mentor/mentees',
          },
          `transfer-submitted:${request.id}`,
        );
      }

      if (cohort.mentorId) {
        await this.notifyTransferRecipients(
          [cohort.mentorId],
          {
            type: NotificationType.TRANSFER_REQUEST_SUBMITTED,
            title: 'A mentee asked to change mentor',
            message: `${menteeName} has asked to move from your cohort "${cohort.name}" to another mentor. The County Mentor will review the request.`,
            entityType: 'COHORT_TRANSFER_REQUEST',
            entityId: request.id,
            actionUrl: '/emonc/mentor/mentees',
          },
          `transfer-submitted-mentor:${request.id}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Transfer request notifications failed for ${requestId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // Notify the mentee after approval/rejection; notify both mentors on approval.
  private async notifyTransferReviewed(requestId: string): Promise<void> {
    try {
      const request = await this.loadTransferRequest(requestId);
      if (!request?.mentee || !request.currentCohort) return;

      const mentee = request.mentee;
      const menteeName = `${mentee.firstName} ${mentee.lastName}`;
      const current = request.currentCohort;
      const destination = request.approvedCohort;
      const approved =
        request.status === CohortTransferRequestStatus.APPROVED &&
        Boolean(destination);
      const comments = request.reviewComments
        ? ` Comments: ${request.reviewComments}`
        : '';

      await this.notifyTransferRecipients(
        [mentee.id],
        {
          type: NotificationType.TRANSFER_REQUEST_REVIEWED,
          title: approved
            ? 'Your mentor change was approved'
            : 'Your mentor change was not approved',
          message: approved
            ? `Hello ${menteeName}, you have been moved to the cohort "${destination!.name}"${destination!.mentor ? ` with ${destination!.mentor.firstName} ${destination!.mentor.lastName}` : ''}. Your progress moved with you.${comments}`
            : `Hello ${menteeName}, your request to change mentor was not approved. You stay in the cohort "${current.name}".${comments}`,
          entityType: 'COHORT_TRANSFER_REQUEST',
          entityId: request.id,
          actionUrl: '/emonc/mentee/cohorts',
        },
        `transfer-reviewed:${request.id}`,
      );

      if (!approved || !destination) return;

      if (current.mentorId) {
        await this.notifyTransferRecipients(
          [current.mentorId],
          {
            type: NotificationType.MENTEE_TRANSFERRED,
            title: 'A mentee moved to another mentor',
            message: `${menteeName} has moved from your cohort "${current.name}" to the cohort "${destination.name}".`,
            entityType: 'COHORT',
            entityId: current.id,
            actionUrl: '/emonc/mentor/mentees',
          },
          `transfer-left:${request.id}`,
        );
      }

      if (destination.mentorId) {
        await this.notifyTransferRecipients(
          [destination.mentorId],
          {
            type: NotificationType.MENTEE_TRANSFERRED,
            title: 'A mentee joined your cohort',
            message: `${menteeName} has moved into your cohort "${destination.name}" from the cohort "${current.name}". Their progress came with them.`,
            entityType: 'COHORT',
            entityId: destination.id,
            actionUrl: '/emonc/mentor/mentees',
          },
          `transfer-joined:${request.id}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Transfer review notifications failed for ${requestId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
