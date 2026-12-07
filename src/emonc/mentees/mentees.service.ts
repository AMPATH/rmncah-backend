
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';

import {
  Repository,
  SelectQueryBuilder,
  Brackets,
  DataSource,
} from 'typeorm';

import { User } from '../../shared/users/entities/user.entity.js';

import { AccountStatus } from '../../shared/users/enum/users.enum.js';

import { OrganizationLevel } from '../../shared/user-organization-assignments/enum/organization-level.enum.js';

import { UserOrganizationAssignment } from '../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';

import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';

import { Role } from '../../shared/rbac/roles/entities/role.entity.js';

import { SystemModule } from '../../shared/rbac/enum/system-module.enum.js';

import { Facility } from '../../facilities/entities/facility.entity.js';

import { CreateMenteeDto } from './dto/create-mentee.dto.js';

import { UsersService } from '../../shared/users/users.service.js';

import { InvitationsService } from '../../shared/invitations/invitations.service.js';

import { AuditService } from '../../shared/audit/audit.service.js';
import { AuditAction } from '../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../shared/audit/enums/audit-module.enum.js';

@Injectable()
export class MenteesService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    private readonly usersService: UsersService,

    private readonly invitationsService: InvitationsService,

    private readonly dataSource: DataSource,

    private readonly audit: AuditService,
  ) {}

  /**
   * Create a mentee account.
   *
   * Workflow:
   * 1. Validate the County Mentor RH actor.
   * 2. Validate the selected facility belongs to the actor's county.
   * 3. Create the pending Mentee account.
   * 4. Create the facility organization assignment.
   * 5. Assign the EMONC MENTEE role.
   * 6. Send the shared invitation after transaction commits.
   *
   * Cohort membership is handled separately by Mentors.
   */
  async create(
    dto: CreateMenteeDto,
    createdBy: string,
    actorOrganizationAssignmentId: string,
  ) {
    if (!actorOrganizationAssignmentId) {
      throw new ForbiddenException(
        'An organization assignment ID is required',
      );
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const now = new Date();

      // 1. Validate the County Mentor RH actor and county assignment.
      const actorRoleAssignment = await manager
        .getRepository(UserRoleAssignment)
        .createQueryBuilder('roleAssignment')
        .innerJoinAndSelect('roleAssignment.role', 'role')
        .innerJoin('roleAssignment.user', 'actorUser')
        .innerJoinAndSelect(
          'roleAssignment.organizationAssignment',
          'organizationAssignment',
        )
        .where('roleAssignment.userId = :createdBy', { createdBy })
        .andWhere('actorUser.status = :status', {
          status: AccountStatus.ACTIVE,
        })
        .andWhere('role.code = :roleCode', {
          roleCode: 'COUNTY_MENTOR_RH',
        })
        .andWhere('role.module = :module', {
          module: SystemModule.EMONC,
        })
        .andWhere('role.isActive = :isActive', {
          isActive: true,
        })
        .andWhere(
          'roleAssignment.organizationAssignmentId = :assignmentId',
          { assignmentId: actorOrganizationAssignmentId },
        )
        .andWhere('roleAssignment.revokedAt IS NULL')
        .andWhere(
          '(roleAssignment.expiresAt IS NULL OR roleAssignment.expiresAt > :now)',
          { now },
        )
        .andWhere('organizationAssignment.userId = :createdBy', {
          createdBy,
        })
        .andWhere('organizationAssignment.level = :level', {
          level: OrganizationLevel.COUNTY,
        })
        .andWhere('organizationAssignment.endDate IS NULL')
        .andWhere('organizationAssignment.startDate <= :now', {
          now,
        })
        .getOne();

      const actorCountyId =
        actorRoleAssignment?.organizationAssignment?.countyId;

      if (!actorCountyId) {
        throw new ForbiddenException(
          'An active County Mentor RH county assignment is required',
        );
      }

      // 2. Validate the selected facility.
      const facility = await manager.getRepository(Facility).findOne({
        where: {
          id: dto.facilityId,
          isActive: true,
        },
        relations: {
          subCounty: true,
        },
      });

      if (!facility || !facility.subCounty) {
        throw new NotFoundException(
          'Active facility or its sub-county not found',
        );
      }

      if (facility.subCounty.countyId !== actorCountyId) {
        throw new ForbiddenException(
          'You may assign mentees only to facilities within your assigned county',
        );
      }

      // 3. Find the active EMONC MENTEE role.
      const menteeRole = await manager.getRepository(Role).findOne({
        where: {
          code: 'MENTEE',
          module: SystemModule.EMONC,
          isActive: true,
        },
      });

      if (!menteeRole) {
        throw new NotFoundException(
          'Active EMONC MENTEE role not found',
        );
      }

      // 4. Create the pending Mentee account inside the transaction.
      // Passing manager prevents UsersService from sending the invitation
      // before the transaction has committed.
      const mentee = await this.usersService.create(
        {
          firstName: dto.firstName,
          lastName: dto.lastName,
          email: dto.email,
          phoneNumber: dto.phoneNumber,
          cadreId: dto.cadreId,
        },
        createdBy,
        manager,
      );

      // 5. Create the facility organization assignment.
      const organizationAssignment = manager
        .getRepository(UserOrganizationAssignment)
        .create({
          userId: mentee.id,
          level: OrganizationLevel.FACILITY,
          facilityId: facility.id,
          countyId: null,
          subCountyId: null,
          communityUnitId: null,
          startDate: now,
          endDate: null,
          assignedBy: createdBy,
        });

      const savedOrganizationAssignment = await manager
        .getRepository(UserOrganizationAssignment)
        .save(organizationAssignment);

      // 6. Assign the MENTEE role at facility scope.
      const roleAssignment = manager
        .getRepository(UserRoleAssignment)
        .create({
          userId: mentee.id,
          roleId: menteeRole.id,
          organizationAssignmentId: savedOrganizationAssignment.id,
          assignedBy: createdBy,
          assignedAt: now,
          expiresAt: null,
          revokedAt: null,
          revokedBy: null,
        });

      await manager
        .getRepository(UserRoleAssignment)
        .save(roleAssignment);

      await this.audit.record(
        {
          module: AuditModule.EMONC,
          action: AuditAction.CREATED,
          actorUserId: createdBy,
          entityType: 'MENTEE',
          entityId: mentee.id,
          description: 'EMONC mentee account created',
          afterValues: {
            facilityId: facility.id,
            roleId: menteeRole.id,
          },
        },
        manager,
      );

      return {
        mentee,
        organizationAssignment: savedOrganizationAssignment,
      };
    });

    // 7. Send the shared invitation only after the transaction commits.
    await this.invitationsService.issueInvitation(
      result.mentee.id,
      createdBy,
    );

    return {
      message: 'Mentee created and invitation sent successfully',
      mentee: result.mentee,
      organizationAssignment: result.organizationAssignment,
    };
  }

  /**
   * Base query for identifying legitimate EMONC mentees.
   *
   * A user qualifies only if they have:
   * - An active facility-level organization assignment.
   * - An active EMONC MENTEE role assigned to that organization.
   * - A non-expired, non-revoked role assignment.
   * - No soft deletion.
   */
  private createMenteeQuery(): SelectQueryBuilder<User> {
    const now = new Date();

    return this.userRepository
      .createQueryBuilder('user')
      .select([
        'user.id',
        'user.firstName',
        'user.lastName',
        'user.email',
        'user.phoneNumber',
        'user.status',
        'user.cadreId',
        'user.createdAt',
      ])
      .innerJoinAndSelect(
        'user.organizationAssignments',
        'organizationAssignment',
        `
          organizationAssignment.level = :level
          AND organizationAssignment.endDate IS NULL
          AND organizationAssignment.startDate <= :now
        `,
        {
          level: OrganizationLevel.FACILITY,
          now,
        },
      )
      .innerJoin(
        UserRoleAssignment,
        'roleAssignment',
        `
          roleAssignment.userId = user.id
          AND roleAssignment.organizationAssignmentId = organizationAssignment.id
        `,
      )
      .innerJoin(
        Role,
        'role',
        'role.id = roleAssignment.roleId',
      )
      .where('role.code = :roleCode', {
        roleCode: 'MENTEE',
      })
      .andWhere('role.module = :module', {
        module: SystemModule.EMONC,
      })
      .andWhere('role.isActive = :roleActive', {
        roleActive: true,
      })
      .andWhere('roleAssignment.revokedAt IS NULL')
      .andWhere(
        '(roleAssignment.expiresAt IS NULL OR roleAssignment.expiresAt > :now)',
        { now },
      )
      .andWhere('roleAssignment.assignedAt <= :now')
      .andWhere('user.deletedAt IS NULL')
      .distinct(true);
  }

  /**
   * Get all mentees with filtering and pagination.
   */
  async findAll(query: {
    search?: string;
    status?: AccountStatus;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(query.page) || 1);

    const limit = Math.min(
      100,
      Math.max(1, Number(query.limit) || 20),
    );

    const queryBuilder = this.createMenteeQuery();

    if (query.status) {
      queryBuilder.andWhere('user.status = :status', {
        status: query.status,
      });
    }

    if (query.search?.trim()) {
      const search = `%${query.search.trim()}%`;

      queryBuilder.andWhere(
        new Brackets((qb) => {
          qb.where('user.firstName LIKE :search', { search })
            .orWhere('user.lastName LIKE :search', { search })
            .orWhere('user.email LIKE :search', { search })
            .orWhere('user.phoneNumber LIKE :search', { search });
        }),
      );
    }

    queryBuilder
      .orderBy('user.firstName', 'ASC')
      .addOrderBy('user.lastName', 'ASC')
      .skip((page - 1) * limit)
      .take(limit);

    const [mentees, total] =
      await queryBuilder.getManyAndCount();

    return {
      data: mentees,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get one mentee by ID.
   */
  async findOne(id: string) {
    const mentee = await this.createMenteeQuery()
      .andWhere('user.id = :id', { id })
      .getOne();

    if (!mentee) {
      throw new NotFoundException(
        `Mentee with ID ${id} not found`,
      );
    }

    return mentee;
  }

  /**
   * Get eligible active mentees.
   */
  async findEligible() {
    return this.createMenteeQuery()
      .andWhere('user.status = :status', {
        status: AccountStatus.ACTIVE,
      })
      .orderBy('user.firstName', 'ASC')
      .addOrderBy('user.lastName', 'ASC')
      .getMany();
  }

  /**
   * Get mentee statistics.
   */
  async getStatistics() {
    const results = await this.createMenteeQuery()
      .select('user.status', 'status')
      .addSelect('COUNT(DISTINCT user.id)', 'count')
      .groupBy('user.status')
      .getRawMany();

    const statistics = {
      total: 0,
      active: 0,
      inactive: 0,
      pending: 0,
      deactivated: 0,
    };

    for (const result of results) {
      const count = Number(result.count);

      statistics.total += count;

      switch (result.status) {
        case AccountStatus.ACTIVE:
          statistics.active = count;
          break;

        case AccountStatus.INACTIVE:
          statistics.inactive = count;
          break;

        case AccountStatus.PENDING:
          statistics.pending = count;
          break;

        case AccountStatus.DEACTIVATED:
          statistics.deactivated = count;
          break;
      }
    }

    return statistics;
  }

  /**
   * Get the logged-in mentee's personal dashboard.
   */
  async getMyDashboard(userId: string) {
    const mentee = await this.createMenteeQuery()
      .andWhere('user.id = :userId', { userId })
      .andWhere('user.status = :status', {
        status: AccountStatus.ACTIVE,
      })
      .getOne();

    if (!mentee) {
      throw new NotFoundException(
        'Active mentee account not found',
      );
    }

    const organization =
      mentee.organizationAssignments?.[0];

    return {
      message: 'Mentee dashboard retrieved successfully',

      profile: {
        id: mentee.id,
        firstName: mentee.firstName,
        lastName: mentee.lastName,
        fullName: `${mentee.firstName} ${mentee.lastName}`,
        email: mentee.email,
        phoneNumber: mentee.phoneNumber,
        facilityId: organization?.facilityId,
        status: mentee.status,
        cadreId: mentee.cadreId,
        joinedAt: mentee.createdAt,
      },

      cohort: null,
      mentor: null,

      learningSummary: {
        totalModules: 0,
        completedModules: 0,
        inProgressModules: 0,
        overallProgress: 0,
      },

      modules: [],
      upcomingSessions: [],

      assessments: {
        pending: [],
        completed: [],
      },
    };
  }
}
