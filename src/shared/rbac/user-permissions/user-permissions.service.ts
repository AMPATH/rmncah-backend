import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { User } from '../../users/entities/user.entity.js';
import { AccountStatus } from '../../users/enum/users.enum.js';
import { UserOrganizationAssignment } from '../../user-organization-assignments/entities/user-organization-assignment.entity.js';

import { Permission } from '../permissions/entities/permission.entity.js';
import { SystemModule } from '../enum/system-module.enum.js';
import { PermissionEffect } from '../enum/permission-effect.enum.js';
import { AuditService } from '../../audit/audit.service.js';
import { AuditModule } from '../../audit/enums/audit-module.enum.js';
import { AuditAction } from '../../audit/enums/audit-action.enum.js';

import { UserPermissionAssignment } from './entities/user-permission-assignment.entity.js';
import { GrantUserPermissionDto } from './dto/grant-user-permission.dto.js';

@Injectable()
export class UserPermissionsService {
  constructor(
    @InjectRepository(UserPermissionAssignment)
    private readonly userPermissionRepository: Repository<UserPermissionAssignment>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    private readonly audit: AuditService,
  ) {}

  /**
   * List individual permission grants for a user.
   * Revoked and expired grants are included for administrative history.
   */
  async findUserPermissions(
    userId: string,
  ): Promise<UserPermissionAssignment[]> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('User not found.');
    }

    return this.userPermissionRepository.find({
      where: { userId },
      relations: {
        permission: true,
        organizationAssignment: true,
        grantedByUser: true,
        revokedByUser: true,
      },
      order: { grantedAt: 'DESC' },
    });
  }

  /**
   * Grant an additional permission directly to one user.
   * This does not modify the permissions attached to the user's role.
   */
  async grantPermission(
    dto: GrantUserPermissionDto,
    actorUserId: string,
  ): Promise<UserPermissionAssignment> {
    return this.userPermissionRepository.manager.transaction(
      async (manager) => {
        const users = manager.getRepository(User);
        const permissions = manager.getRepository(Permission);
        const organizationAssignments =
          manager.getRepository(UserOrganizationAssignment);
        const assignments = manager.getRepository(UserPermissionAssignment);

        const user = await users.findOne({
          where: { id: dto.userId, status: AccountStatus.ACTIVE },
        });

        if (!user) {
          throw new NotFoundException(
            'An active target user could not be found.',
          );
        }

        const permission = await permissions.findOne({
          where: { id: dto.permissionId },
        });

        if (!permission) {
          throw new NotFoundException('Permission not found.');
        }

        let organizationAssignmentId: string | null = null;
        const now = new Date();

        if (permission.module === SystemModule.PLATFORM) {
          if (dto.organizationAssignmentId) {
            throw new BadRequestException(
              'Platform permissions cannot have an organizational assignment.',
            );
          }
        } else {
          if (!dto.organizationAssignmentId) {
            throw new BadRequestException(
              'An organizational assignment is required for MPDSR and EMONC permissions.',
            );
          }

          const organizationAssignment =
            await organizationAssignments
              .createQueryBuilder('organizationAssignment')
              .where('organizationAssignment.id = :id', {
                id: dto.organizationAssignmentId,
              })
              .andWhere('organizationAssignment.userId = :userId', {
                userId: dto.userId,
              })
              .andWhere('organizationAssignment.endDate IS NULL')
              .andWhere('organizationAssignment.startDate <= :now', {
                now,
              })
              .getOne();

          if (!organizationAssignment) {
            throw new BadRequestException(
              'The organizational assignment must be active and belong to the target user.',
            );
          }

          organizationAssignmentId = organizationAssignment.id;
        }

        let expiresAt: Date | null = null;

        if (dto.expiresAt) {
          expiresAt = new Date(dto.expiresAt);

          if (Number.isNaN(expiresAt.getTime()) || expiresAt <= now) {
            throw new BadRequestException(
              'The permission expiry date must be in the future.',
            );
          }
        }

        const existingQuery = assignments
          .createQueryBuilder('assignment')
          .where('assignment.userId = :userId', { userId: dto.userId })
          .andWhere('assignment.permissionId = :permissionId', {
            permissionId: dto.permissionId,
          })
          .andWhere('assignment.revokedAt IS NULL')
          .andWhere(
            '(assignment.expiresAt IS NULL OR assignment.expiresAt > :now)',
            { now },
          );

        if (organizationAssignmentId) {
          existingQuery.andWhere(
            'assignment.organizationAssignmentId = :organizationAssignmentId',
            { organizationAssignmentId },
          );
        } else {
          existingQuery.andWhere(
            'assignment.organizationAssignmentId IS NULL',
          );
        }

        const effect = dto.effect ?? PermissionEffect.GRANT;

        // One active record per permission and scope: a grant or a removal.
        if (await existingQuery.getOne()) {
          throw new ConflictException(
            'The user already has an active individual grant or removal of this permission in the specified scope.',
          );
        }

        const assignment = assignments.create({
          userId: dto.userId,
          permissionId: dto.permissionId,
          organizationAssignmentId,
          effect,
          grantedBy: actorUserId,
          grantedAt: now,
          expiresAt,
          revokedAt: null,
          revokedBy: null,
        });

        const saved = await assignments.save(assignment);

        await this.audit.record(
          {
            actorUserId,
            module: AuditModule.RBAC,
            action:
              effect === PermissionEffect.REMOVE
                ? AuditAction.USER_PERMISSION_REMOVED
                : AuditAction.USER_PERMISSION_GRANTED,
            entityType: 'USER_PERMISSION_ASSIGNMENT',
            entityId: saved.id,
            details: {
              userId: saved.userId,
              permissionId: saved.permissionId,
              permissionCode: permission.code,
              module: permission.module,
              organizationAssignmentId,
              effect,
              expiresAt: expiresAt?.toISOString() ?? null,
            },
          },
          manager,
        );

        const result = await assignments.findOne({
          where: { id: saved.id },
          relations: {
            permission: true,
            organizationAssignment: true,
            grantedByUser: true,
          },
        });

        if (!result) {
          throw new NotFoundException(
            'The permission grant could not be retrieved after creation.',
          );
        }

        return result;
      },
    );
  }

  /**
   * Revoke an individual permission grant without changing role permissions.
   */
  async revokePermission(
    assignmentId: string,
    actorUserId: string,
  ): Promise<UserPermissionAssignment> {
    return this.userPermissionRepository.manager.transaction(
      async (manager) => {
        const assignments = manager.getRepository(UserPermissionAssignment);

        const assignment = await assignments.findOne({
          where: { id: assignmentId },
          relations: { permission: true },
        });

        if (!assignment) {
          throw new NotFoundException(
            'Individual user permission assignment not found.',
          );
        }

        if (assignment.revokedAt) {
          throw new ConflictException(
            'This individual permission grant has already been revoked.',
          );
        }

        const now = new Date();

        assignment.revokedAt = now;
        assignment.revokedBy = actorUserId;

        const saved = await assignments.save(assignment);

        await this.audit.record(
          {
            actorUserId,
            module: AuditModule.RBAC,
            action: 'USER_PERMISSION_REVOKED',
            entityType: 'USER_PERMISSION_ASSIGNMENT',
            entityId: saved.id,
            details: {
              userId: saved.userId,
              permissionId: saved.permissionId,
              permissionCode: assignment.permission.code,
              organizationAssignmentId: saved.organizationAssignmentId,
            },
          },
          manager,
        );

        const result = await assignments.findOne({
          where: { id: saved.id },
          relations: {
            permission: true,
            organizationAssignment: true,
            grantedByUser: true,
            revokedByUser: true,
          },
        });

        if (!result) {
          throw new NotFoundException(
            'The revoked permission grant could not be retrieved.',
          );
        }

        return result;
      },
    );
  }
}
