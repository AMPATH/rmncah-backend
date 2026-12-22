
import { BadRequestException, Injectable } from '@nestjs/common';

import { AccountStatus } from '../../users/enum/users.enum.js';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Permission } from '../permissions/entities/permission.entity.js';
import { SystemModule } from '../enum/system-module.enum.js';
import { UserPermissionAssignment } from '../user-permissions/entities/user-permission-assignment.entity.js';
import { PermissionEffect } from '../enum/permission-effect.enum.js';
import { RoleScopeType } from '../enum/role-scope-type.enum.js';

const SCOPE_INDEPENDENT_MPDSR_ROLE = 'PCN_COORDINATOR';

export const SCOPE_INDEPENDENT_MPDSR_PERMISSIONS = [
  'mpdsr.recommendation_escalations.read',
  'mpdsr.recommendation_escalations.claim',
  'mpdsr.recommendations.reassign',
];

const SCOPE_INDEPENDENT_EMONC_ROLE = 'PROGRAM_LEAD';

export const SCOPE_INDEPENDENT_EMONC_REPORT_PERMISSIONS = [
  'emonc.reports.read',
  'emonc.reports.export',
];

@Injectable()
export class AuthorizationService {
  constructor(
    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,

    @InjectRepository(UserPermissionAssignment)
    private readonly userPermissionAssignmentRepository: Repository<UserPermissionAssignment>,
  ) {}

  /**
   * Retrieves permissions granted to a user within a module
   * and, where applicable, a specific organizational assignment.
   *
   * PLATFORM roles are system-wide.
   * MPDSR PCN_COORDINATOR has specific scope-independent permissions.
   * EMONC PROGRAM_LEAD has scope-independent report permissions only.
   * Other MPDSR and EMONC permissions require an active organization assignment.
   */
  async getUserPermissions(
    userId: string,
    module: SystemModule,
    organizationAssignmentId?: string,
  ): Promise<Permission[]> {
    if (module === SystemModule.PLATFORM && organizationAssignmentId) {
      throw new BadRequestException(
        'Platform permissions cannot have an organizational assignment.',
      );
    }

    const scopeIndependentMpdsr =
      module === SystemModule.MPDSR && !organizationAssignmentId;

    const scopeIndependentEmoncReports =
      module === SystemModule.EMONC && !organizationAssignmentId;

    if (
      module !== SystemModule.PLATFORM &&
      !organizationAssignmentId &&
      !scopeIndependentMpdsr &&
      !scopeIndependentEmoncReports
    ) {
      throw new BadRequestException(
        'An organizational assignment is required for module permissions.',
      );
    }

    const now = new Date();

    const query = this.permissionRepository
      .createQueryBuilder('permission')
      .innerJoin('permission.rolePermissions', 'rolePermission')
      .innerJoin('rolePermission.role', 'role')
      .innerJoin('role.userAssignments', 'assignment')
      .leftJoin('assignment.organizationAssignment', 'organizationAssignment')
      .where('assignment.userId = :userId', { userId })
      .andWhere('permission.module = :module', { module })
      .andWhere('role.module = :module', { module })
      .andWhere('role.isActive = :isActive', { isActive: true })
      .andWhere('assignment.revokedAt IS NULL')
      .andWhere(
        '(assignment.expiresAt IS NULL OR assignment.expiresAt > :now)',
        { now },
      );

    if (module === SystemModule.PLATFORM) {
      query.andWhere('assignment.organizationAssignmentId IS NULL');
    } else if (scopeIndependentMpdsr) {
      query
        .innerJoin('assignment.user', 'assignedUser')
        .andWhere('assignment.organizationAssignmentId IS NULL')
        .andWhere('role.code = :scopeIndependentRole', {
          scopeIndependentRole: SCOPE_INDEPENDENT_MPDSR_ROLE,
        })
        .andWhere('permission.code IN (:...scopeIndependentPermissions)', {
          scopeIndependentPermissions: SCOPE_INDEPENDENT_MPDSR_PERMISSIONS,
        })
        .andWhere('assignedUser.status = :activeUserStatus', {
          activeUserStatus: AccountStatus.ACTIVE,
        })
        .andWhere('assignedUser.deletedAt IS NULL');
    } else if (scopeIndependentEmoncReports) {
      query
        .innerJoin('assignment.user', 'assignedUser')
        .andWhere('assignment.organizationAssignmentId IS NULL')
        .andWhere('role.code = :scopeIndependentRole', {
          scopeIndependentRole: SCOPE_INDEPENDENT_EMONC_ROLE,
        })
        .andWhere('role.scopeType = :scopeType', {
          scopeType: RoleScopeType.ROLE_ONLY,
        })
        .andWhere('permission.code IN (:...scopeIndependentPermissions)', {
          scopeIndependentPermissions:
            SCOPE_INDEPENDENT_EMONC_REPORT_PERMISSIONS,
        })
        .andWhere('assignedUser.status = :activeUserStatus', {
          activeUserStatus: AccountStatus.ACTIVE,
        })
        .andWhere('assignedUser.deletedAt IS NULL');
    } else {
      query
        .andWhere(
          'assignment.organizationAssignmentId = :organizationAssignmentId',
          { organizationAssignmentId },
        )
        .andWhere('organizationAssignment.userId = :userId', { userId })
        .andWhere('organizationAssignment.endDate IS NULL')
        .andWhere('organizationAssignment.startDate <= :now', { now });
    }

    const rolePermissions = await query.distinct(true).getMany();

    // Scope-independent MPDSR and EMONC exceptions are role-only.
    // Direct permission assignments must never expand these exceptions.
    if (scopeIndependentMpdsr || scopeIndependentEmoncReports) {
      return rolePermissions;
    }

    const directQuery = this.userPermissionAssignmentRepository
      .createQueryBuilder('userPermissionAssignment')
      .innerJoinAndSelect(
        'userPermissionAssignment.permission',
        'directPermission',
      )
      .where('userPermissionAssignment.userId = :userId', { userId })
      .andWhere('directPermission.module = :module', { module })
      .andWhere('userPermissionAssignment.revokedAt IS NULL')
      .andWhere(
        '(userPermissionAssignment.expiresAt IS NULL OR userPermissionAssignment.expiresAt > :now)',
        { now },
      );

    if (module === SystemModule.PLATFORM) {
      directQuery.andWhere(
        'userPermissionAssignment.organizationAssignmentId IS NULL',
      );
    } else {
      directQuery
        .innerJoin(
          'userPermissionAssignment.organizationAssignment',
          'directOrganizationAssignment',
        )
        .andWhere(
          'userPermissionAssignment.organizationAssignmentId = :organizationAssignmentId',
          { organizationAssignmentId },
        )
        .andWhere('directOrganizationAssignment.userId = :userId', {
          userId,
        })
        .andWhere('directOrganizationAssignment.endDate IS NULL')
        .andWhere('directOrganizationAssignment.startDate <= :now', { now });
    }

    const directAssignments = await directQuery.getMany();
    const permissionsById = new Map<string, Permission>();

    for (const permission of rolePermissions) {
      permissionsById.set(permission.id, permission);
    }

    // Individual grants add permissions; individual removals then take away
    // permissions their roles give, at this place only.
    for (const assignment of directAssignments) {
      if (assignment.effect !== PermissionEffect.REMOVE) {
        permissionsById.set(assignment.permission.id, assignment.permission);
      }
    }

    for (const assignment of directAssignments) {
      if (assignment.effect === PermissionEffect.REMOVE) {
        permissionsById.delete(assignment.permission.id);
      }
    }

    return [...permissionsById.values()];
  }

  /**
   * Checks whether a user has a particular permission.
   */
  async hasPermission(
    userId: string,
    permissionCode: string,
    module: SystemModule,
    organizationAssignmentId?: string,
  ): Promise<boolean> {
    const permissions = await this.getUserPermissions(
      userId,
      module,
      organizationAssignmentId,
    );

    return permissions.some((permission) => permission.code === permissionCode);
  }

  /**
   * Checks whether a user has at least one supplied permission.
   */
  async hasAnyPermission(
    userId: string,
    permissionCodes: string[],
    module: SystemModule,
    organizationAssignmentId?: string,
  ): Promise<boolean> {
    if (permissionCodes.length === 0) {
      return false;
    }

    const permissions = await this.getUserPermissions(
      userId,
      module,
      organizationAssignmentId,
    );

    const userPermissionCodes = new Set(
      permissions.map((permission) => permission.code),
    );

    return permissionCodes.some((code) => userPermissionCodes.has(code));
  }

  /**
   * Checks whether a user has every supplied permission.
   */
  async hasAllPermissions(
    userId: string,
    permissionCodes: string[],
    module: SystemModule,
    organizationAssignmentId?: string,
  ): Promise<boolean> {
    if (permissionCodes.length === 0) {
      return false;
    }

    const permissions = await this.getUserPermissions(
      userId,
      module,
      organizationAssignmentId,
    );

    const userPermissionCodes = new Set(
      permissions.map((permission) => permission.code),
    );

    return permissionCodes.every((code) => userPermissionCodes.has(code));
  }
}
