
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { User } from '../../users/entities/user.entity.js';
import { AccountStatus } from '../../users/enum/users.enum.js';
import { Facility } from '../../../facilities/entities/facility.entity.js';
import { UserOrganizationAssignment } from '../../user-organization-assignments/entities/user-organization-assignment.entity.js';
import { OrganizationLevel } from '../../user-organization-assignments/enum/organization-level.enum.js';

import { Role } from '../roles/entities/role.entity.js';
import { RoleScopeType } from '../enum/role-scope-type.enum.js';
import { SystemModule } from '../enum/system-module.enum.js';
import { RbacAuditService } from '../audit/rbac-audit.service.js';

import { UserRoleAssignment } from './entities/user-role-assignment.entity.js';
import { CreateUserRoleAssignmentDto } from './dto/create-user-role-assignment.dto.js';

/**
 * When enabled, a user may hold only one distinct role per programme.
 * The same role may still cover several organizational locations.
 */
function oneRolePerModule(): boolean {
  return process.env.RBAC_ONE_ROLE_PER_MODULE === 'true';
}

@Injectable()
export class UserRoleAssignmentsService {
  constructor(
    @InjectRepository(UserRoleAssignment)
    private readonly assignmentRepository: Repository<UserRoleAssignment>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,

    @InjectRepository(UserOrganizationAssignment)
    private readonly organizationAssignmentRepository: Repository<UserOrganizationAssignment>,

    @InjectRepository(Facility)
    private readonly facilityRepository: Repository<Facility>,

    private readonly audit: RbacAuditService,
  ) {}

  /**
   * Assign only MENTOR or MENTEE to a facility
   * within the County Mentor RH's assigned county.
   */
  async assignRoleForCountyMentorRh(
    dto: CreateUserRoleAssignmentDto,
    assignedBy: string,
    actorOrganizationAssignmentId: string,
    manager?: EntityManager,
  ): Promise<UserRoleAssignment> {
    const assignmentRepository = manager
      ? manager.getRepository(UserRoleAssignment)
      : this.assignmentRepository;

    const roleRepository = manager
      ? manager.getRepository(Role)
      : this.roleRepository;

    const organizationAssignmentRepository = manager
      ? manager.getRepository(UserOrganizationAssignment)
      : this.organizationAssignmentRepository;

    const facilityRepository = manager
      ? manager.getRepository(Facility)
      : this.facilityRepository;

    const now = new Date();

    // Verify that the actor has an active County Mentor RH role
    // attached to the specified county organizational assignment.
    const actorRoleAssignment = await assignmentRepository
      .createQueryBuilder('roleAssignment')
      .innerJoinAndSelect('roleAssignment.role', 'role')
      .innerJoin('roleAssignment.user', 'actorUser')
      .innerJoinAndSelect(
        'roleAssignment.organizationAssignment',
        'organizationAssignment',
      )
      .where('roleAssignment.userId = :actorId', {
        actorId: assignedBy,
      })
      .andWhere('actorUser.status = :accountStatus', {
        accountStatus: AccountStatus.ACTIVE,
      })
      .andWhere('organizationAssignment.userId = :actorId', {
        actorId: assignedBy,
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
      .andWhere('role.scopeType = :scopeType', {
        scopeType: RoleScopeType.ORGANIZATION,
      })
      .andWhere('role.organizationLevel = :organizationLevel', {
        organizationLevel: OrganizationLevel.COUNTY,
      })
      .andWhere(
        'roleAssignment.organizationAssignmentId = :assignmentId',
        {
          assignmentId: actorOrganizationAssignmentId,
        },
      )
      .andWhere('roleAssignment.revokedAt IS NULL')
      .andWhere(
        '(roleAssignment.expiresAt IS NULL OR roleAssignment.expiresAt > :now)',
        { now },
      )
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

    // Confirm that the requested role exists.
    const targetRole = await roleRepository.findOne({
      where: {
        id: dto.roleId,
      },
    });

    if (!targetRole) {
      throw new NotFoundException('Role not found');
    }

    // County Mentor RH may create only facility-level Mentor
    // and Mentee role assignments.
    if (
      targetRole.module !== SystemModule.EMONC ||
      !['MENTOR', 'MENTEE'].includes(targetRole.code) ||
      targetRole.scopeType !== RoleScopeType.ORGANIZATION ||
      targetRole.organizationLevel !== OrganizationLevel.FACILITY
    ) {
      throw new ForbiddenException(
        'County Mentor RH may assign only the MENTOR or MENTEE role',
      );
    }

    if (!dto.organizationAssignmentId) {
      throw new BadRequestException(
        'A facility organizational assignment is required',
      );
    }

    // Verify the target user's facility organizational assignment.
    const targetOrganizationAssignment =
      await organizationAssignmentRepository.findOne({
        where: {
          id: dto.organizationAssignmentId,
        },
      });

    if (
      !targetOrganizationAssignment ||
      targetOrganizationAssignment.userId !== dto.userId ||
      targetOrganizationAssignment.level !== OrganizationLevel.FACILITY ||
      !targetOrganizationAssignment.facilityId ||
      targetOrganizationAssignment.endDate !== null ||
      targetOrganizationAssignment.startDate > now
    ) {
      throw new ForbiddenException(
        'The target user must have an active facility-level organizational assignment',
      );
    }

    // Confirm that the facility exists and is active.
    const facility = await facilityRepository.findOne({
      where: {
        id: targetOrganizationAssignment.facilityId,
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

    // Ensure the facility belongs to the County Mentor RH's county.
    if (facility.subCounty.countyId !== actorCountyId) {
      throw new ForbiddenException(
        'You may assign roles only to facilities within your assigned county',
      );
    }

    // Reuse the standard role assignment validations and persistence.
    return this.assignRole(dto, assignedBy, manager);
  }

  /**
   * Assign a role after validating the user, role and organizational scope.
   */
  async assignRole(
    dto: CreateUserRoleAssignmentDto,
    assignedBy: string,
    manager?: EntityManager,
  ): Promise<UserRoleAssignment> {
    const assignmentRepository = manager
      ? manager.getRepository(UserRoleAssignment)
      : this.assignmentRepository;

    const userRepository = manager
      ? manager.getRepository(User)
      : this.userRepository;

    const roleRepository = manager
      ? manager.getRepository(Role)
      : this.roleRepository;

    const organizationAssignmentRepository = manager
      ? manager.getRepository(UserOrganizationAssignment)
      : this.organizationAssignmentRepository;

    const now = new Date();

    // Prevent users from assigning roles to themselves.
    if (dto.userId === assignedBy) {
      throw new BadRequestException(
        'Users cannot assign roles to themselves',
      );
    }

    // Confirm that the target user exists.
    const user = await userRepository.findOne({
      where: {
        id: dto.userId,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Confirm that the role exists.
    const role = await roleRepository.findOne({
      where: {
        id: dto.roleId,
      },
    });

    if (!role) {
      throw new NotFoundException('Role not found');
    }

    if (!role.isActive) {
      throw new BadRequestException(
        'Cannot assign an inactive role',
      );
    }

    // Validate the role's configured scope.
    // The Role record is authoritative; role codes are not hardcoded here.
    switch (role.scopeType) {
      case RoleScopeType.ORGANIZATION:
        if (!role.organizationLevel) {
          throw new BadRequestException(
            `Role ${role.code} has no organization level configured`,
          );
        }
        break;

      case RoleScopeType.PLATFORM:
      case RoleScopeType.ROLE_ONLY:
        if (role.organizationLevel !== null) {
          throw new BadRequestException(
            `Role ${role.code} must not have an organization level`,
          );
        }
        break;

      default:
        throw new BadRequestException(
          `Role ${role.code} has an invalid scope configuration`,
        );
    }

    let organizationAssignment: UserOrganizationAssignment | null = null;

    // PLATFORM and ROLE_ONLY roles do not require an organizational assignment.
    if (role.scopeType !== RoleScopeType.ORGANIZATION) {
      if (dto.organizationAssignmentId) {
        throw new BadRequestException(
          'This role does not require an organizational assignment',
        );
      }
    } else {
      // Operational roles must have an organizational assignment.
      if (!dto.organizationAssignmentId) {
        throw new BadRequestException(
          `Role ${role.code} requires an organizational assignment`,
        );
      }

      organizationAssignment =
        await organizationAssignmentRepository.findOne({
          where: {
            id: dto.organizationAssignmentId,
          },
        });

      if (!organizationAssignment) {
        throw new NotFoundException(
          'Organizational assignment not found',
        );
      }

      // The organizational assignment must belong to the target user.
      if (organizationAssignment.userId !== dto.userId) {
        throw new BadRequestException(
          'The organizational assignment does not belong to this user',
        );
      }

      // The assignment level must match the role's required level.
      if (organizationAssignment.level !== role.organizationLevel) {
        throw new BadRequestException(
          `Role ${role.code} requires an organization level of ${role.organizationLevel}`,
        );
      }

      // An ended organizational assignment cannot receive a role.
      if (organizationAssignment.endDate !== null) {
        throw new BadRequestException(
          'Cannot assign a role to an ended organizational assignment',
        );
      }

      // A future organizational assignment is not active yet.
      if (organizationAssignment.startDate > now) {
        throw new BadRequestException(
          'Cannot assign a role to an organizational assignment that has not started',
        );
      }
    }

    // Validate the optional role expiry date.
    const expiresAt = dto.expiresAt
      ? new Date(dto.expiresAt)
      : null;

    if (expiresAt && expiresAt.getTime() <= now.getTime()) {
      throw new BadRequestException(
        'The expiry date must be in the future',
      );
    }

    // Prevent duplicate active assignments in the same scope.
    const duplicateQuery = assignmentRepository
      .createQueryBuilder('assignment')
      .where('assignment.userId = :userId', {
        userId: dto.userId,
      })
      .andWhere('assignment.roleId = :roleId', {
        roleId: dto.roleId,
      })
      .andWhere('assignment.revokedAt IS NULL')
      .andWhere(
        '(assignment.expiresAt IS NULL OR assignment.expiresAt > :now)',
        { now },
      );

    if (dto.organizationAssignmentId) {
      duplicateQuery.andWhere(
        'assignment.organizationAssignmentId = :organizationAssignmentId',
        {
          organizationAssignmentId: dto.organizationAssignmentId,
        },
      );
    } else {
      duplicateQuery.andWhere(
        'assignment.organizationAssignmentId IS NULL',
      );
    }

    const existingAssignment = await duplicateQuery.getOne();

    if (existingAssignment) {
      throw new ConflictException(
        'The user already has this active role in this organizational scope',
      );
    }

    // Optional policy: prevent a different active role in the same module.
    // Multiple assignments of the same role across locations remain allowed.
    if (oneRolePerModule() && role.module !== SystemModule.PLATFORM) {
      const otherRole = await assignmentRepository
        .createQueryBuilder('assignment')
        .innerJoinAndSelect('assignment.role', 'heldRole')
        .where('assignment.userId = :userId', {
          userId: dto.userId,
        })
        .andWhere('heldRole.module = :module', {
          module: role.module,
        })
        .andWhere('assignment.roleId <> :roleId', {
          roleId: role.id,
        })
        .andWhere('assignment.revokedAt IS NULL')
        .andWhere(
          '(assignment.expiresAt IS NULL OR assignment.expiresAt > :now)',
          { now },
        )
        .getOne();

      if (otherRole) {
        throw new ConflictException(
          `The user already has the ${role.module} role ${otherRole.role.name}. Revoke it before giving another ${role.module} role.`,
        );
      }
    }

    // Create the role assignment and preserve its assignment history.
    const assignment = assignmentRepository.create({
      userId: dto.userId,
      roleId: dto.roleId,
      organizationAssignmentId: dto.organizationAssignmentId ?? null,
      organizationAssignment,
      assignedBy,
      assignedAt: now,
      expiresAt,
    });

    const saved = await assignmentRepository.save(assignment);

    await this.audit.record(
      {
        actorUserId: assignedBy,
        action: 'ROLE_ASSIGNED',
        entityType: 'USER_ROLE_ASSIGNMENT',
        entityId: saved.id,
        details: {
          userId: dto.userId,
          roleId: role.id,
          roleCode: role.code,
          organizationAssignmentId: dto.organizationAssignmentId ?? null,
          expiresAt,
        },
      },
      manager,
    );

    return saved;
  }

  /**
   * Retrieve all role assignments.
   */
  async findAll(): Promise<UserRoleAssignment[]> {
    return this.assignmentRepository.find({
      relations: {
        user: true,
        role: {
          permissions: {
            permission: true,
          },
        },
        organizationAssignment: true,
      },
      order: {
        assignedAt: 'DESC',
      },
    });
  }

  /**
   * Retrieve one role assignment by its ID.
   */
  async findOne(id: string): Promise<UserRoleAssignment> {
    const assignment = await this.assignmentRepository.findOne({
      where: {
        id,
      },
      relations: {
        user: true,
        role: {
          permissions: {
            permission: true,
          },
        },
        organizationAssignment: true,
      },
    });

    if (!assignment) {
      throw new NotFoundException('Role assignment not found');
    }

    return assignment;
  }

  /**
   * Retrieve all role assignments belonging to a user.
   */
  async findUserAssignments(
    userId: string,
  ): Promise<UserRoleAssignment[]> {
    const user = await this.userRepository.findOne({
      where: {
        id: userId,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.assignmentRepository.find({
      where: {
        userId,
      },
      relations: {
        role: {
          permissions: {
            permission: true,
          },
        },
        organizationAssignment: true,
      },
      order: {
        assignedAt: 'DESC',
      },
    });
  }

  /**
   * Revoke a role assignment without deleting its history.
   */
  async revokeRole(
    id: string,
    revokedBy: string,
  ): Promise<UserRoleAssignment> {
    const assignment = await this.findOne(id);

    if (assignment.revokedAt) {
      throw new ConflictException(
        'This role assignment has already been revoked',
      );
    }

    assignment.revokedAt = new Date();
    assignment.revokedBy = revokedBy;

    const saved = await this.assignmentRepository.save(assignment);

    await this.audit.record({
      actorUserId: revokedBy,
      action: 'ROLE_REVOKED',
      entityType: 'USER_ROLE_ASSIGNMENT',
      entityId: saved.id,
      details: {
        userId: saved.userId,
        roleId: saved.roleId,
      },
    });

    return saved;
  }
}