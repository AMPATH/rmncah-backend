import { normalizeEmail } from './utils/normalize-email.js';

import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { UpdateUserDto } from './dto/update-user.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { User } from './entities/user.entity.js';
import { UserLocation } from './user-locations/entities/user-location.entity.js';
import { Invitation } from '../invitations/entities/invitation.entity.js';
import { AccountStatus } from './enum/users.enum.js';

import { UserRoleAssignment } from '../rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { SystemModule } from '../rbac/enum/system-module.enum.js';
import { RoleScopeType } from '../rbac/enum/role-scope-type.enum.js';
import { Role } from '../rbac/roles/entities/role.entity.js';

import { UserOrganizationAssignment } from '../user-organization-assignments/entities/user-organization-assignment.entity.js';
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

    const email = normalizeEmail(createUserDto.email);

    // Check whether email already exists.
    const existingUser = await repository.findOne({
      where: [{ email }, { normalizedEmail: normalizeEmail(email) }],
    });

    if (existingUser) {
      throw new ConflictException(
        'An account already exists for this email address',
      );
    }

    // Check whether phone number already exists.
    if (createUserDto.phoneNumber) {
      const existingPhoneNumber = await repository.findOne({
        where: {
          phoneNumber: createUserDto.phoneNumber,
        },
      });

      if (existingPhoneNumber) {
        throw new ConflictException('Phone number is already registered');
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
      await this.invitationsService.issueInvitation(user.id, createdBy ?? null);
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

    const { facilityId, roleCode, roleExpiresAt, ...userDto } = dto;

    // Only Mentor and Mentee accounts can be created through this workflow.
    if (roleCode !== 'MENTOR' && roleCode !== 'MENTEE') {
      throw new BadRequestException(
        'Only MENTOR or MENTEE roles can be assigned through this workflow.',
      );
    }

    // Create the user, facility assignment and role assignment
    // within one database transaction.
    const user = await this.dataSource.transaction(async (manager) => {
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
            organizationAssignmentId: actorOrganizationAssignmentId,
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
        .andWhere('organizationAssignment.userId = :createdBy', { createdBy })
        .andWhere('organizationAssignment.level = :level', {
          level: OrganizationLevel.COUNTY,
        })
        .andWhere('organizationAssignment.endDate IS NULL')
        .andWhere('organizationAssignment.startDate <= :now', { now })
        .getOne();

      const countyAssignment = actorRoleAssignment?.organizationAssignment;

      if (!countyAssignment) {
        throw new ForbiddenException(
          'Only an active EMONC County Mentor RH with a valid county assignment can create Mentor or Mentee accounts.',
        );
      }

      // Step 1: Create the pending user account.
      // Do not send an invitation inside the transaction.
      const newUser = await this.create(userDto, createdBy, manager, false);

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
        ...(roleExpiresAt ? { expiresAt: roleExpiresAt } : {}),
      };

      // Step 5: Assign the Mentor or Mentee role.
      await this.userRoleAssignmentsService.assignRoleForCountyMentorRh(
        roleDto,
        createdBy,
        actorOrganizationAssignmentId,
        manager,
      );

      return newUser;
    });

    // The transaction has committed successfully.
    // Issue the invitation using the shared Invitations service.
    await this.invitationsService.issueInvitation(user.id, createdBy);

    return user;
  }

  // Retrieve all users.

  async findAll(): Promise<User[]> {
    return this.userRepository.find({
      withDeleted: true,
    });
  }

  // Retrieve one user by ID.
  async findOne(id: string): Promise<User> {
    const user = await this.userRepository.findOne({
      where: { id },
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    return user;
  }

  // Find user by email.
  async findByEmail(email: string): Promise<User | null> {
    return this.userRepository.findOne({
      where: {
        normalizedEmail: normalizeEmail(email),
      },
    });
  }

  // Find user by email, including password hash.
  async findByEmailWithPassword(email: string): Promise<User | null> {
    return this.userRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.normalizedEmail = :email', {
        email: normalizeEmail(email),
      })
      .getOne();
  }

  // Find a user by ID and explicitly include password hash.
  async findByIdWithPassword(id: string): Promise<User | null> {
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
      const email = normalizeEmail(updateData.email);

      const existingUser = await this.userRepository.findOne({
        where: [{ email }, { normalizedEmail: normalizeEmail(email) }],
      });

      if (existingUser && existingUser.id !== id) {
        throw new ConflictException(
          'An account already exists for this email address',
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
      actualChangedFields.includes('status') && previousStatus !== saved.status;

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

  // Permanently delete an eligible user account.
  async permanentlyDelete(id: string, actorUserId: string): Promise<void> {
    if (id === actorUserId) {
      throw new ForbiddenException(
        'You cannot permanently delete your own account.',
      );
    }

    try {
      await this.dataSource.transaction(async (manager) => {
        const invitationRepository = manager.getRepository(Invitation);
        const userRepository = manager.getRepository(User);

        // Lock invitations first, matching the invitation acceptance lock order.
        const invitations = await invitationRepository
          .createQueryBuilder('invitation')
          .where('invitation.userId = :userId', { userId: id })
          .orderBy('invitation.createdAt', 'DESC')
          .addOrderBy('invitation.id', 'DESC')
          .setLock('pessimistic_write')
          .getMany();

        // Lock the account after its invitations.
        const user = await userRepository.findOne({
          where: { id },
          withDeleted: true,
          lock: { mode: 'pessimistic_write' },
        });

        if (!user) {
          throw new NotFoundException(`User with ID ${id} not found`);
        }

        // Active accounts must be deactivated before permanent deletion.
        if (user.status === AccountStatus.ACTIVE) {
          throw new ForbiddenException(
            'Active user accounts cannot be permanently deleted. Deactivate the account first.',
          );
        }

        if (user.status === AccountStatus.DEACTIVATED) {
          // Deactivated accounts are eligible, subject to protected-record checks.
        } else if (user.status === AccountStatus.PENDING) {
          // A pending account must never have accepted an invitation.
          if (user.invitationAcceptedAt) {
            throw new ConflictException(
              'This account has an invitation acceptance record and cannot be permanently deleted as pending.',
            );
          }

          const acceptedInvitation = invitations.find(
            (invitation) => invitation.acceptedAt !== null,
          );

          if (acceptedInvitation) {
            throw new ConflictException(
              'An accepted invitation prevents permanent deletion.',
            );
          }

          const latestInvitation = invitations[0];

          if (!latestInvitation) {
            throw new ConflictException(
              'The pending account has no invitation record to verify its expiry.',
            );
          }

          if (latestInvitation.revokedAt) {
            throw new ConflictException(
              'The latest invitation was revoked. A pending account can only be permanently deleted after its invitation expires.',
            );
          }

          if (latestInvitation.expiresAt > new Date()) {
            throw new ConflictException(
              'The invitation has not expired. Pending accounts can only be permanently deleted after invitation expiry.',
            );
          }
        } else {
          throw new ConflictException(
            `Accounts with status ${user.status} are not eligible for permanent deletion.`,
          );
        }

        // Facility mappings belong to the account, not its historical activity.
        await manager.getRepository(UserLocation).delete({ userId: id });

        // Role assignments must go before organization assignments, because
        // userRoleAssignments.organizationAssignmentId is a RESTRICT foreign key.
        await manager.getRepository(UserRoleAssignment).delete({ userId: id });

        // userOrganizationAssignments.userId is RESTRICT, so these rows must be
        // removed explicitly before the user row can be deleted.
        await manager
          .getRepository(UserOrganizationAssignment)
          .delete({ userId: id });

        // Sessions, refresh tokens and invitations for this account are removed
        // by their ON DELETE CASCADE foreign keys when the user row is deleted.

        await this.audit.record(
          {
            module: AuditModule.USERS,
            action: AuditAction.DELETED,
            actorUserId,
            entityType: 'USER',
            entityId: id,
            description: 'User account permanently deleted',
            beforeValues: {
              email: user.email,
              status: user.status,
            },
          },
          manager,
        );

        // Other protected historical relationships remain subject to FK restrictions.
        // If one exists, the whole transaction rolls back, including the cleanup above.
        await userRepository.delete(id);
      });
    } catch (error: unknown) {
      if (
        error instanceof ConflictException ||
        error instanceof ForbiddenException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }

      // Convert MySQL foreign-key restriction failures into a safe API conflict.
      const databaseError = error as {
        code?: string;
        errno?: number;
        driverError?: {
          code?: string;
          errno?: number;
        };
      };

      const code = databaseError.driverError?.code ?? databaseError.code;
      const errno = databaseError.driverError?.errno ?? databaseError.errno;

      if (code === 'ER_ROW_IS_REFERENCED_2' || errno === 1451) {
        throw new ConflictException(
          'The user cannot be permanently deleted because protected records still reference this account.',
        );
      }

      throw error;
    }
  }

  // Delete user.
  async delete(id: string): Promise<void> {
    await this.findOne(id);
    await this.userRepository.delete(id);
  }

  // Soft-deactivate a user account and revoke its access.
  async deactivate(id: string, deletedBy: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const userRepository = manager.getRepository(User);

      // Check that the account exists before changing related records.
      const existingUser = await userRepository.findOne({
        where: { id },
      });

      if (!existingUser) {
        throw new NotFoundException(`User with ID ${id} not found`);
      }

      if (existingUser.status === AccountStatus.DEACTIVATED) {
        throw new ConflictException('User account is already deactivated');
      }

      // Revoke invitations before locking the user.
      // Invitation acceptance locks the invitation before the user.
      await this.invitationsService.revokeUserInvitations(id, manager);

      // Lock the account before changing its status.
      const user = await userRepository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!user) {
        throw new NotFoundException(`User with ID ${id} not found`);
      }

      if (user.status === AccountStatus.DEACTIVATED) {
        throw new ConflictException('User account is already deactivated');
      }

      // Preserve the account's previous status for restoration.
      user.statusBeforeDeletion = user.status;
      user.status = AccountStatus.DEACTIVATED;
      user.deletedBy = deletedBy;

      await userRepository.save(user);

      // Revoke all active login sessions in this transaction.
      await this.sessionsService.revokeAllSessions(id, manager);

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
        throw new NotFoundException(`User with ID ${id} not found`);
      }

      if (!user.deletedAt) {
        throw new ConflictException('User account is not deactivated');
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
