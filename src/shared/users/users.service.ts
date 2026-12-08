
import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  Repository,
} from 'typeorm';

import { UpdateUserDto } from './dto/update-user.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { User } from './entities/user.entity.js';
import { AccountStatus } from './enum/users.enum.js';

import { UserRoleAssignment } from '../rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { SystemModule } from '../rbac/enum/system-module.enum.js';
import { RoleScopeType } from '../rbac/enum/role-scope-type.enum.js';
import { Role } from '../rbac/roles/entities/role.entity.js';

import { OrganizationLevel } from '../user-organization-assignments/enum/organization-level.enum.js';
import { CreateUserOrganizationAssignmentDto } from '../user-organization-assignments/dto/create-user-organization-assignment.dto.js';
import { UserOrganizationAssignmentsService } from '../user-organization-assignments/user-organization-assignments.service.js';

import { CreateUserRoleAssignmentDto } from '../rbac/user-role-assignments/dto/create-user-role-assignment.dto.js';
import { UserRoleAssignmentsService } from '../rbac/user-role-assignments/user-role-assignments.service.js';

import { CreateEmoncMentorMenteeDto } from './dto/create-emonc-mentor-mentee.dto.js';

import { InvitationsService } from '../invitations/invitations.service.js';
import { SessionsService } from '../../auth/sessions/sessions.service.js';

import { AuditService } from '../audit/audit.service.js';
import type { AuditEntry } from '../audit/audit.types.js';
import { AuditAction } from '../audit/enums/audit-action.enum.js';
import { AuditModule } from '../audit/enums/audit-module.enum.js';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    private readonly invitationsService: InvitationsService,
    private readonly sessionsService: SessionsService,
    private readonly dataSource: DataSource,

    private readonly userOrganizationAssignmentsService: UserOrganizationAssignmentsService,
    private readonly userRoleAssignmentsService: UserRoleAssignmentsService,

    private readonly audit: AuditService,
  ) {}

  // Create a new user account.
  async create(
    createUserDto: CreateUserDto,
    createdBy?: string,
    manager?: EntityManager,
    sendInvitation = true,
  ): Promise<User> {
    const repository = manager
      ? manager.getRepository(User)
      : this.userRepository;

    const email = createUserDto.email.toLowerCase();

    // Check whether email already exists.
    const existingUser = await repository.findOne({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException('Email is already registered');
    }

    // Check whether phone number already exists.
    if (createUserDto.phoneNumber) {
      const existingPhoneNumber = await repository.findOne({
        where: {
          phoneNumber: createUserDto.phoneNumber,
        },
      });

      if (existingPhoneNumber) {
        throw new ConflictException(
          'Phone number is already registered',
        );
      }
    }

    // Prepare the new pending user account.
    const newUser = repository.create({
      ...createUserDto,
      email,
      passwordHash: null,
      mustChangePassword: true,
      status: AccountStatus.PENDING,
      createdBy: createdBy ?? null,
    });

    // Save using the transaction-aware repository.
    const user = await repository.save(newUser);

    const createdEntry: AuditEntry = {
      module: AuditModule.USERS,
      action: AuditAction.CREATED,
      actorUserId: createdBy ?? null,
      entityType: 'USER',
      entityId: user.id,
      description: 'User account created',
      afterValues: { email: user.email, status: user.status },
    };

    // Inside a caller's transaction the audit row commits with the user.
    if (manager) {
      await this.audit.record(createdEntry, manager);
    } else {
      await this.audit.recordSafe(createdEntry);
    }

    // Invitations are issued only outside an existing transaction.
    if (!manager && sendInvitation) {
      await this.invitationsService.issueInvitation(
        user.id,
        createdBy ?? null,
      );
    }

    return user;
  }

  // Create an EmONC Mentor or Mentee account and all required assignments atomically.
  async createEmoncMentorMentee(
    dto: CreateEmoncMentorMenteeDto,
    createdBy: string,
    actorOrganizationAssignmentId: string,
  ): Promise<User> {
    if (!actorOrganizationAssignmentId) {
      throw new ForbiddenException(
        'An active county organization assignment is required.',
      );
    }

    const {
      facilityId,
      roleCode,
      roleExpiresAt,
      ...userDto
    } = dto;

    // Only Mentor and Mentee accounts can be created through this workflow.
    if (roleCode !== 'MENTOR' && roleCode !== 'MENTEE') {
      throw new BadRequestException(
        'Only MENTOR or MENTEE roles can be assigned through this workflow.',
      );
    }

    // Create the user, facility assignment and role assignment
    // within one database transaction.
    const user = await this.dataSource.transaction(
      async (manager) => {
        const now = new Date();

        // Verify the caller's active EMONC County Mentor RH role
        // and corresponding county organizational assignment.
        const actorRoleAssignment = await manager
          .getRepository(UserRoleAssignment)
          .createQueryBuilder('assignment')
          .innerJoin('assignment.role', 'role')
          .innerJoin('assignment.user', 'actorUser')
          .innerJoinAndSelect(
            'assignment.organizationAssignment',
            'organizationAssignment',
          )
          .where('assignment.userId = :createdBy', {
            createdBy,
          })
          .andWhere('actorUser.status = :accountStatus', {
            accountStatus: AccountStatus.ACTIVE,
          })
          .andWhere(
            'assignment.organizationAssignmentId = :organizationAssignmentId',
            {
              organizationAssignmentId:
                actorOrganizationAssignmentId,
            },
          )
          .andWhere('role.code = :roleCode', {
            roleCode: 'COUNTY_MENTOR_RH',
          })
          .andWhere('role.module = :module', {
            module: SystemModule.EMONC,
          })
          .andWhere('role.isActive = :roleIsActive', {
            roleIsActive: true,
          })
          .andWhere('role.scopeType = :scopeType', {
            scopeType: RoleScopeType.ORGANIZATION,
          })
          .andWhere('role.organizationLevel = :level', {
            level: OrganizationLevel.COUNTY,
          })
          .andWhere('assignment.revokedAt IS NULL')
          .andWhere(
            '(assignment.expiresAt IS NULL OR assignment.expiresAt > :now)',
            { now },
          )
          .andWhere(
            'organizationAssignment.userId = :createdBy',
            { createdBy },
          )
          .andWhere('organizationAssignment.level = :level', {
            level: OrganizationLevel.COUNTY,
          })
          .andWhere('organizationAssignment.endDate IS NULL')
          .andWhere(
            'organizationAssignment.startDate <= :now',
            { now },
          )
          .getOne();

        const countyAssignment =
          actorRoleAssignment?.organizationAssignment;

        if (!countyAssignment) {
          throw new ForbiddenException(
            'Only an active EMONC County Mentor RH with a valid county assignment can create Mentor or Mentee accounts.',
          );
        }

        // Step 1: Create the pending user account.
        // Do not send an invitation inside the transaction.
        const newUser = await this.create(
          userDto,
          createdBy,
          manager,
          false,
        );

        // Step 2: Create the user's facility organizational assignment.
        const organizationDto: CreateUserOrganizationAssignmentDto = {
          userId: newUser.id,
          level: OrganizationLevel.FACILITY,
          facilityId,
          // Start one minute ago, so the role check never sees a "future" start date.
          startDate: new Date(Date.now() - 60_000).toISOString(),
        };

        const facilityAssignment =
          await this.userOrganizationAssignmentsService.createForCountyMentorRh(
            organizationDto,
            createdBy,
            actorOrganizationAssignmentId,
            manager,
          );

        // Step 3: Retrieve the required active EMONC facility role.
        const role = await manager.getRepository(Role).findOne({
          where: {
            code: roleCode,
            module: SystemModule.EMONC,
            isActive: true,
            scopeType: RoleScopeType.ORGANIZATION,
            organizationLevel: OrganizationLevel.FACILITY,
          },
        });

        if (!role) {
          throw new NotFoundException(
            `Active EMONC ${roleCode} facility role was not found.`,
          );
        }

        // Step 4: Prepare the role assignment.
        const roleDto: CreateUserRoleAssignmentDto = {
          userId: newUser.id,
          roleId: role.id,
          organizationAssignmentId: facilityAssignment.id,
          ...(roleExpiresAt
            ? { expiresAt: roleExpiresAt }
            : {}),
        };

        // Step 5: Assign the Mentor or Mentee role.
        await this.userRoleAssignmentsService.assignRoleForCountyMentorRh(
          roleDto,
          createdBy,
          actorOrganizationAssignmentId,
          manager,
        );

        return newUser;
      },
    );

    // The transaction has committed successfully.
    // Issue the invitation using the shared Invitations service.
    await this.invitationsService.issueInvitation(
      user.id,
      createdBy,
    );

    return user;
  }

  // Retrieve all users.
  async findAll(): Promise<User[]> {
    return this.userRepository.find();
  }

  // Retrieve one user by ID.
  async findOne(id: string): Promise<User> {
    const user = await this.userRepository.findOne({
      where: { id },
    });

    if (!user) {
      throw new NotFoundException(
        `User with ID ${id} not found`,
      );
    }

    return user;
  }

  // Find user by email.
  async findByEmail(email: string): Promise<User | null> {
    return this.userRepository.findOne({
      where: {
        email: email.toLowerCase(),
      },
    });
  }

  // Find user by email, including password hash.
  async findByEmailWithPassword(
    email: string,
  ): Promise<User | null> {
    return this.userRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', {
        email: email.toLowerCase(),
      })
      .getOne();
  }

  // Find a user by ID and explicitly include password hash.
  async findByIdWithPassword(
    id: string,
  ): Promise<User | null> {
    return this.userRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :id', { id })
      .getOne();
  }

  // Update password only if the verified hash has not changed.
  async updatePasswordIfUnchanged(
    id: string,
    currentPasswordHash: string,
    newPasswordHash: string,
  ): Promise<boolean> {
    const result = await this.userRepository.update(
      {
        id,
        passwordHash: currentPasswordHash,
      },
      {
        passwordHash: newPasswordHash,
        mustChangePassword: false,
      },
    );

    return (result.affected ?? 0) === 1;
  }

  // Update last successful login timestamp.
  async updateLastLogin(id: string): Promise<void> {
    await this.userRepository.update(id, {
      lastLoginAt: new Date(),
    });
  }

  // Update user details.
  async update(
    id: string,
    updateData: UpdateUserDto & {
      status?: AccountStatus;
    },
    actorUserId?: string | null,
  ): Promise<User> {
    const user = await this.findOne(id);

    if (updateData.email) {
      const email = updateData.email.toLowerCase();

      const existingUser = await this.findByEmail(email);

      if (existingUser && existingUser.id !== id) {
        throw new ConflictException(
          'Email is already registered',
        );
      }

      updateData.email = email;
    }

    const changedFields = Object.keys(updateData).filter(
      (key) => !['passwordHash', 'password'].includes(key),
    );

    const currentValues = user as unknown as Record<string, unknown>;
    const previousValues: Record<string, unknown> = {};

    for (const key of changedFields) {
      previousValues[key] = currentValues[key] ?? null;
    }

    const previousStatus = user.status;

    Object.assign(user, updateData);

    const saved = await this.userRepository.save(user);
    const savedValues = saved as unknown as Record<string, unknown>;

    const actualChangedFields = changedFields.filter(
      (key) =>
        JSON.stringify(previousValues[key]) !==
        JSON.stringify(savedValues[key] ?? null),
    );

    // Keep profile values out of the audit trail. Account status transitions
    // are safe and useful to retain as explicit before/after values.
    const statusChanged =
      actualChangedFields.includes('status') &&
      previousStatus !== saved.status;

    if (actualChangedFields.length > 0) {
      await this.audit.recordSafe({
        module: AuditModule.USERS,
        action: AuditAction.UPDATED,
        actorUserId: actorUserId ?? null,
        entityType: 'USER',
        entityId: id,
        description: 'User account updated',
        ...(statusChanged
          ? {
              beforeValues: { status: previousStatus },
              afterValues: { status: saved.status },
            }
          : {}),
        metadata: {
          changedFields: actualChangedFields,
        },
      });
    }

    return saved;
  }

  // Delete user.
  async delete(id: string): Promise<void> {
    await this.findOne(id);
    await this.userRepository.delete(id);
  }

  // Soft-deactivate a user account and revoke its access.
  async deactivate(
    id: string,
    deletedBy: string,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const userRepository = manager.getRepository(User);

      // Check that the account exists before changing related records.
      const existingUser = await userRepository.findOne({
        where: { id },
      });

      if (!existingUser) {
        throw new NotFoundException(
          `User with ID ${id} not found`,
        );
      }

      if (existingUser.status === AccountStatus.DEACTIVATED) {
        throw new ConflictException(
          'User account is already deactivated',
        );
      }

      // Revoke invitations before locking the user.
      // Invitation acceptance locks the invitation before the user.
      await this.invitationsService.revokeUserInvitations(
        id,
        manager,
      );

      // Lock the account before changing its status.
      const user = await userRepository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!user) {
        throw new NotFoundException(
          `User with ID ${id} not found`,
        );
      }

      if (user.status === AccountStatus.DEACTIVATED) {
        throw new ConflictException(
          'User account is already deactivated',
        );
      }

      // Preserve the account's previous status for restoration.
      user.statusBeforeDeletion = user.status;
      user.status = AccountStatus.DEACTIVATED;
      user.deletedBy = deletedBy;

      await userRepository.save(user);

      // Revoke all active login sessions in this transaction.
      await this.sessionsService.revokeAllSessions(
        id,
        manager,
      );

      // Set deletedAt using TypeORM's soft-delete mechanism.
      await userRepository.softDelete(id);

      await this.audit.record(
        {
          module: AuditModule.USERS,
          action: AuditAction.DEACTIVATED,
          actorUserId: deletedBy,
          entityType: 'USER',
          entityId: id,
          description: 'User account deactivated',
          beforeValues: { status: user.statusBeforeDeletion },
          afterValues: { status: AccountStatus.DEACTIVATED },
        },
        manager,
      );
    });
  }

  // Restore a previously soft-deactivated user account.
  async restore(id: string, actorUserId?: string | null): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const userRepository = manager.getRepository(User);

      // Include soft-deleted accounts and lock the selected record.
      const user = await userRepository.findOne({
        where: { id },
        withDeleted: true,
        lock: { mode: 'pessimistic_write' },
      });

      if (!user) {
        throw new NotFoundException(
          `User with ID ${id} not found`,
        );
      }

      if (!user.deletedAt) {
        throw new ConflictException(
          'User account is not deactivated',
        );
      }

      if (!user.statusBeforeDeletion) {
        throw new ConflictException(
          'Previous account status is unavailable; manual review is required',
        );
      }

      const restoredStatus = user.statusBeforeDeletion;

      // Restore the exact status that existed before deactivation.
      user.status = user.statusBeforeDeletion;
      user.statusBeforeDeletion = null;
      user.deletedBy = null;

      await userRepository.recover(user);

      await this.audit.record(
        {
          module: AuditModule.USERS,
          action: AuditAction.RESTORED,
          actorUserId: actorUserId ?? null,
          entityType: 'USER',
          entityId: id,
          description: 'User account restored',
          beforeValues: { status: AccountStatus.DEACTIVATED },
          afterValues: { status: restoredStatus },
        },
        manager,
      );
    });
  }
}