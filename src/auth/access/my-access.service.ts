
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { UserPermissionAssignment } from '../../shared/rbac/user-permissions/entities/user-permission-assignment.entity.js';
import { PermissionEffect } from '../../shared/rbac/enum/permission-effect.enum.js';
import { SystemModule } from '../../shared/rbac/enum/system-module.enum.js';

import {
  SCOPE_INDEPENDENT_MPDSR_PERMISSIONS,
  SCOPE_INDEPENDENT_EMONC_REPORT_PERMISSIONS,
} from '../../shared/rbac/authorization/authorization.service.js';

import type { UserOrganizationAssignment } from '../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';
import type { OrganizationLevel } from '../../shared/user-organization-assignments/enum/organization-level.enum.js';
import { RoleScopeType } from '../../shared/rbac/enum/role-scope-type.enum.js';

const SCOPE_INDEPENDENT_EMONC_ROLE = 'PROGRAM_LEAD';

export interface AccessRole {
  code: string;
  name: string;
  module: SystemModule;
  scopeType: RoleScopeType;
  organizationLevel: OrganizationLevel | null;
}

export interface AccessPlace {
  organizationAssignmentId: string;
  level: OrganizationLevel;
  place: { id: string; name: string } | null;
  roles: AccessRole[];
  permissions: string[];
}

export interface MyAccess {
  modules: SystemModule[];
  platform: { roles: AccessRole[]; permissions: string[] };
  places: AccessPlace[];
  // Programme roles held without a place, with only approved permissions.
  withoutPlace: { roles: AccessRole[]; permissions: string[] };
}

function placeOf(assignment: UserOrganizationAssignment) {
  const place =
    assignment.communityUnit ??
    assignment.facility ??
    assignment.subCounty ??
    assignment.county ??
    null;

  return place ? { id: place.id, name: place.name } : null;
}

@Injectable()
export class MyAccessService {
  constructor(
    @InjectRepository(UserRoleAssignment)
    private readonly roleAssignments: Repository<UserRoleAssignment>,

    @InjectRepository(UserPermissionAssignment)
    private readonly permissionAssignments: Repository<UserPermissionAssignment>,
  ) {}

  async getAccess(userId: string): Promise<MyAccess> {
    const now = new Date();

    const assignments = await this.roleAssignments
      .createQueryBuilder('assignment')
      .innerJoinAndSelect('assignment.role', 'role')
      .leftJoinAndSelect('role.permissions', 'rolePermission')
      .leftJoinAndSelect('rolePermission.permission', 'permission')
      .leftJoinAndSelect(
        'assignment.organizationAssignment',
        'organizationAssignment',
      )
      .leftJoinAndSelect('organizationAssignment.county', 'county')
      .leftJoinAndSelect('organizationAssignment.subCounty', 'subCounty')
      .leftJoinAndSelect('organizationAssignment.facility', 'facility')
      .leftJoinAndSelect(
        'organizationAssignment.communityUnit',
        'communityUnit',
      )
      .where('assignment.userId = :userId', { userId })
      .andWhere('assignment.revokedAt IS NULL')
      .andWhere(
        '(assignment.expiresAt IS NULL OR assignment.expiresAt > :now)',
        { now },
      )
      .andWhere('role.isActive = :isActive', { isActive: true })
      .andWhere(
        `(assignment.organizationAssignmentId IS NULL OR (
          organizationAssignment.userId = :userId
          AND organizationAssignment.endDate IS NULL
          AND organizationAssignment.startDate <= :now))`,
        { userId, now },
      )
      .getMany();

    const platformRoles: AccessRole[] = [];
    const platformPermissions = new Set<string>();

    const places = new Map<string, AccessPlace & { codes: Set<string> }>();

    const modules = new Set<SystemModule>();

    const roleOnlyRoles: AccessRole[] = [];
    const roleOnlyPermissions = new Set<string>();

    const usableWithoutPlace = new Set<string>([
      ...SCOPE_INDEPENDENT_MPDSR_PERMISSIONS,
      ...SCOPE_INDEPENDENT_EMONC_REPORT_PERMISSIONS,
    ]);

    for (const assignment of assignments) {
      const { role } = assignment;

      const accessRole: AccessRole = {
        code: role.code,
        name: role.name,
        module: role.module,
        scopeType: role.scopeType,
        organizationLevel: role.organizationLevel,
      };

      // A permission only counts within its role's own programme.
      const codes = (role.permissions ?? [])
        .map((rolePermission) => rolePermission.permission)
        .filter(
          (permission) => permission && permission.module === role.module,
        )
        .map((permission) => permission.code);

      modules.add(role.module);

      const organization = assignment.organizationAssignment;

      if (!organization) {
        if (role.module === SystemModule.PLATFORM) {
          platformRoles.push(accessRole);
          codes.forEach((code) => platformPermissions.add(code));
        } else if (role.scopeType === RoleScopeType.ROLE_ONLY) {
          roleOnlyRoles.push(accessRole);

          const permittedCodes = codes.filter((code) => {
            if (!usableWithoutPlace.has(code)) {
              return false;
            }

            // Only PROGRAM_LEAD may expose scope-independent EMONC reports.
            if (role.module === SystemModule.EMONC) {
              return (
                role.code === SCOPE_INDEPENDENT_EMONC_ROLE &&
                SCOPE_INDEPENDENT_EMONC_REPORT_PERMISSIONS.includes(code)
              );
            }

            return true;
          });

          permittedCodes.forEach((code) => roleOnlyPermissions.add(code));
        }

        continue;
      }

      let entry = places.get(organization.id);

      if (!entry) {
        entry = {
          organizationAssignmentId: organization.id,
          level: organization.level,
          place: placeOf(organization),
          roles: [],
          permissions: [],
          codes: new Set<string>(),
        };

        places.set(organization.id, entry);
      }

      entry.roles.push(accessRole);
      codes.forEach((code) => entry.codes.add(code));
    }

    // Individual permissions: grants add to a place (or the platform), removals
    // then take away permissions the roles there give. Same rule as the guard.
    const individual = await this.permissionAssignments
      .createQueryBuilder('individual')
      .innerJoinAndSelect('individual.permission', 'permission')
      .where('individual.userId = :userId', { userId })
      .andWhere('individual.revokedAt IS NULL')
      .andWhere(
        '(individual.expiresAt IS NULL OR individual.expiresAt > :now)',
        { now },
      )
      .getMany();

    const codesAt = (
      organizationAssignmentId: string | null,
      module: SystemModule,
    ) => {
      if (organizationAssignmentId === null) {
        return module === SystemModule.PLATFORM ? platformPermissions : null;
      }
      const entry = places.get(organizationAssignmentId);
      return entry && entry.roles.some((role) => role.module === module)
        ? entry.codes
        : null;
    };

    for (const effect of [PermissionEffect.GRANT, PermissionEffect.REMOVE]) {
      for (const item of individual) {
        if ((item.effect ?? PermissionEffect.GRANT) !== effect) continue;
        const codes = codesAt(
          item.organizationAssignmentId,
          item.permission.module,
        );
        if (!codes) continue;
        if (effect === PermissionEffect.GRANT) codes.add(item.permission.code);
        else codes.delete(item.permission.code);
      }
    }

    return {
      modules: [...modules].sort(),
      platform: {
        roles: platformRoles,
        permissions: [...platformPermissions].sort(),
      },
      places: [...places.values()].map(({ codes, ...place }) => ({
        ...place,
        permissions: [...codes].sort(),
      })),
      withoutPlace: {
        roles: roleOnlyRoles,
        permissions: [...roleOnlyPermissions].sort(),
      },
    };
  }
}
