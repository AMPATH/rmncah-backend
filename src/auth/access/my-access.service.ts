import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { SystemModule } from '../../shared/rbac/enum/system-module.enum.js';
import type { UserOrganizationAssignment } from '../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';
import type { OrganizationLevel } from '../../shared/user-organization-assignments/enum/organization-level.enum.js';

export interface AccessRole {
  code: string;
  name: string;
  module: SystemModule;
}

export interface AccessPlace {
  organizationAssignmentId: string;
  level: OrganizationLevel;
  place: { id: string; name: string } | null;
  roles: AccessRole[];
  // What the person can do at this place.
  permissions: string[];
}

export interface MyAccess {
  // Programmes the person can open.
  modules: SystemModule[];
  platform: { roles: AccessRole[]; permissions: string[] };
  places: AccessPlace[];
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

    for (const assignment of assignments) {
      const { role } = assignment;
      const accessRole: AccessRole = {
        code: role.code,
        name: role.name,
        module: role.module,
      };
      // A permission only counts within its role's own programme.
      const codes = (role.permissions ?? [])
        .map((rolePermission) => rolePermission.permission)
        .filter((permission) => permission && permission.module === role.module)
        .map((permission) => permission.code);

      modules.add(role.module);

      const organization = assignment.organizationAssignment;
      if (!organization) {
        if (role.module === SystemModule.PLATFORM) {
          platformRoles.push(accessRole);
          codes.forEach((code) => platformPermissions.add(code));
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
    };
  }
}
