import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  In,
  type EntityManager,
  Repository,
} from 'typeorm';

import { Permission } from '../permissions/entities/permission.entity.js';
import { RolePermission } from '../role-permissions/entities/role-permission.entity.js';
import { SystemModule } from '../enum/system-module.enum.js';
import { RoleScopeType } from '../enum/role-scope-type.enum.js';
import { OrganizationLevel } from '../../user-organization-assignments/enum/organization-level.enum.js';
import { UserRoleAssignment } from '../user-role-assignments/entities/user-role-assignment.entity.js';
import { AuditService } from '../../audit/audit.service.js';
import { AuditModule } from '../../audit/enums/audit-module.enum.js';

import { CreateRoleDto } from './dto/create-role.dto.js';
import { UpdateRoleDto } from './dto/update-role.dto.js';
import { Role } from './entities/role.entity.js';

export type RoleWithUsage = Role & {
  activeUserCount: number;
};

@Injectable()
export class RolesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly rbacAuditService: AuditService,
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
  ) {}

  async findAll(
    module?: SystemModule,
    includeInactive = false,
  ): Promise<RoleWithUsage[]> {
    const roles = await this.roleRepository.find({
      where: {
        ...(module ? { module } : {}),
        ...(!includeInactive ? { isActive: true } : {}),
      },
      relations: {
        permissions: {
          permission: true,
        },
      },
      order: {
        module: 'ASC',
        name: 'ASC',
      },
    });

    const counts = await this.activeUserCounts(
      roles.map((role) => role.id),
      this.dataSource.manager,
    );

    return roles.map((role) => ({
      ...role,
      activeUserCount: counts.get(role.id) ?? 0,
    }));
  }

  async findByCode(code: string): Promise<RoleWithUsage | null> {
    const role = await this.roleRepository.findOne({
      where: { code },
      relations: {
        permissions: {
          permission: true,
        },
      },
    });

    if (!role) {
      return null;
    }

    return {
      ...role,
      activeUserCount: await this.getActiveUserCount(
        role.id,
        this.dataSource.manager,
      ),
    };
  }

  async create(
    dto: CreateRoleDto,
    actorUserId: string,
  ): Promise<RoleWithUsage> {
    const code = dto.code?.trim() || this.codeFromName(dto.name);

    this.validateScope(
      dto.module,
      dto.scopeType,
      dto.organizationLevel,
    );

    return this.dataSource.transaction(async (manager) => {
      const roles = manager.getRepository(Role);
      const permissions = manager.getRepository(Permission);
      const rolePermissions = manager.getRepository(RolePermission);

      const existing = await roles.findOne({
        where: { code },
      });

      if (existing) {
        throw new ConflictException(
          `Role code "${code}" is already in use.`,
        );
      }

      const selectedPermissions = await this.validatePermissions(
        permissions,
        dto.permissionIds,
        dto.module,
      );

      const role = await roles.save(
        roles.create({
          code,
          name: dto.name.trim(),
          description: dto.description ?? null,
          module: dto.module,
          scopeType: dto.scopeType,
          organizationLevel: dto.organizationLevel ?? null,
          isActive: true,
        }),
      );

      if (selectedPermissions.length > 0) {
        await rolePermissions.save(
          selectedPermissions.map((permission) =>
            rolePermissions.create({
              roleId: role.id,
              permissionId: permission.id,
            }),
          ),
        );
      }

      await this.rbacAuditService.record(
        {
          actorUserId,
          module: AuditModule.RBAC,
          action: 'ROLE_CREATED',
          entityType: 'ROLE',
          entityId: role.id,
          details: {
            code: role.code,
            module: role.module,
            scopeType: role.scopeType,
            organizationLevel: role.organizationLevel,
            permissionIds: selectedPermissions.map(
              (permission) => permission.id,
            ),
          },
        },
        manager,
      );

      return this.findRoleWithUsage(manager, role.id);
    });
  }

  async update(
    code: string,
    dto: UpdateRoleDto,
    actorUserId: string,
  ): Promise<RoleWithUsage> {
    return this.dataSource.transaction(async (manager) => {
      const roles = manager.getRepository(Role);
      const permissions = manager.getRepository(Permission);
      const rolePermissions = manager.getRepository(RolePermission);
      const assignments = manager.getRepository(UserRoleAssignment);

      const role = await roles.findOne({
        where: { code },
        lock: { mode: 'pessimistic_write' },
      });

      if (!role) {
        throw new NotFoundException(`Role "${code}" not found.`);
      }

      if (Object.keys(dto).length === 0) {
        return this.findRoleWithUsage(manager, role.id);
      }

      const nextModule = dto.module ?? role.module;
      const nextScopeType = dto.scopeType ?? role.scopeType;
      const nextOrganizationLevel =
        dto.organizationLevel !== undefined
          ? dto.organizationLevel
          : role.organizationLevel;

      this.validateScope(
        nextModule,
        nextScopeType,
        nextOrganizationLevel,
      );

      const scopeChanged =
        nextModule !== role.module ||
        nextScopeType !== role.scopeType ||
        nextOrganizationLevel !== role.organizationLevel;

      if (scopeChanged) {
        // Keep historical assignments intact: changing a role's scope
        // after it has been assigned could change their interpretation.
        const assignmentCount = await assignments.count({
          where: { roleId: role.id },
        });

        if (assignmentCount > 0) {
          throw new ConflictException(
            'A role module or scope cannot be changed after role assignments have been recorded. Create a new role instead.',
          );
        }
      }

      // Validate the complete replacement before modifying existing mappings.
      const selectedPermissions =
        dto.permissionIds !== undefined
          ? await this.validatePermissions(
              permissions,
              dto.permissionIds,
              nextModule,
            )
          : undefined;

      if (dto.name !== undefined) {
        role.name = dto.name.trim();
      }

      if (dto.description !== undefined) {
        role.description = dto.description;
      }

      role.module = nextModule;
      role.scopeType = nextScopeType;
      role.organizationLevel = nextOrganizationLevel;

      await roles.save(role);

      if (selectedPermissions !== undefined) {
        await rolePermissions.delete({ roleId: role.id });

        if (selectedPermissions.length > 0) {
          await rolePermissions.save(
            selectedPermissions.map((permission) =>
              rolePermissions.create({
                roleId: role.id,
                permissionId: permission.id,
              }),
            ),
          );
        }
      }

      await this.rbacAuditService.record(
        {
          actorUserId,
          module: AuditModule.RBAC,
          action: 'ROLE_UPDATED',
          entityType: 'ROLE',
          entityId: role.id,
          details: {
            updatedFields: Object.keys(dto),
            permissionIds:
              dto.permissionIds !== undefined
                ? selectedPermissions?.map((permission) => permission.id) ?? []
                : null,
            module: role.module,
            scopeType: role.scopeType,
            organizationLevel: role.organizationLevel,
          },
        },
        manager,
      );

      return this.findRoleWithUsage(manager, role.id);
    });
  }

  async deactivate(
    code: string,
    actorUserId: string,
  ): Promise<RoleWithUsage> {
    return this.dataSource.transaction(async (manager) => {
      const roles = manager.getRepository(Role);
      const role = await roles.findOne({
        where: { code },
        lock: { mode: 'pessimistic_write' },
      });

      if (!role) {
        throw new NotFoundException(`Role "${code}" not found.`);
      }

      if (role.code === 'SYSTEM_ADMIN') {
        throw new BadRequestException(
          'The SYSTEM_ADMIN role cannot be deactivated.',
        );
      }

      if (!role.isActive) {
        return this.findRoleWithUsage(manager, role.id);
      }

      role.isActive = false;
      await roles.save(role);

      await this.rbacAuditService.record(
        {
          actorUserId,
          module: AuditModule.RBAC,
          action: 'ROLE_DEACTIVATED',
          entityType: 'ROLE',
          entityId: role.id,
          details: { code: role.code },
        },
        manager,
      );

      return this.findRoleWithUsage(manager, role.id);
    });
  }

  async activate(
    code: string,
    actorUserId: string,
  ): Promise<RoleWithUsage> {
    return this.dataSource.transaction(async (manager) => {
      const roles = manager.getRepository(Role);
      const role = await roles.findOne({
        where: { code },
        lock: { mode: 'pessimistic_write' },
      });

      if (!role) {
        throw new NotFoundException(`Role "${code}" not found.`);
      }

      if (role.isActive) {
        return this.findRoleWithUsage(manager, role.id);
      }

      role.isActive = true;
      await roles.save(role);

      await this.rbacAuditService.record(
        {
          actorUserId,
          module: AuditModule.RBAC,
          action: 'ROLE_ACTIVATED',
          entityType: 'ROLE',
          entityId: role.id,
          details: { code: role.code },
        },
        manager,
      );

      return this.findRoleWithUsage(manager, role.id);
    });
  }

  private codeFromName(name: string): string {
    let code = name
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 50)
      .replace(/_+$/g, '');

    if (!code) {
      code = 'ROLE';
    } else if (!/^[A-Z]/.test(code)) {
      code = `ROLE_${code}`.slice(0, 50).replace(/_+$/g, '');
    }

    return code;
  }

  private validateScope(
    module: SystemModule,
    scopeType: RoleScopeType,
    organizationLevel: OrganizationLevel | null | undefined,
  ): void {
    if (scopeType === RoleScopeType.PLATFORM) {
      if (module !== SystemModule.PLATFORM || organizationLevel != null) {
        throw new BadRequestException(
          'PLATFORM scope requires the PLATFORM module and no organization level.',
        );
      }
      return;
    }

    if (scopeType === RoleScopeType.ROLE_ONLY) {
      if (module === SystemModule.PLATFORM || organizationLevel != null) {
        throw new BadRequestException(
          'ROLE_ONLY scope requires a non-PLATFORM module and no organization level.',
        );
      }
      return;
    }

    if (scopeType === RoleScopeType.ORGANIZATION) {
      if (module === SystemModule.PLATFORM || organizationLevel == null) {
        throw new BadRequestException(
          'ORGANIZATION scope requires a non-PLATFORM module and an organization level.',
        );
      }
      return;
    }

    throw new BadRequestException('Invalid role scope type.');
  }

  private async validatePermissions(
    repository: Repository<Permission>,
    permissionIds: string[],
    module: SystemModule,
  ): Promise<Permission[]> {
    const uniqueIds = [...new Set(permissionIds)];

    if (uniqueIds.length === 0) {
      return [];
    }

    const selected = await repository.find({
      where: { id: In(uniqueIds) },
    });

    if (selected.length !== uniqueIds.length) {
      throw new BadRequestException(
        'One or more selected permissions do not exist.',
      );
    }

    const invalid = selected.filter(
      (permission) => permission.module !== module,
    );

    if (invalid.length > 0) {
      throw new BadRequestException(
        'A role can only contain permissions belonging to its own module.',
      );
    }

    return selected;
  }

  private async activeUserCounts(
    roleIds: string[],
    manager: EntityManager,
  ): Promise<Map<string, number>> {
    if (roleIds.length === 0) {
      return new Map();
    }

    const rows = await manager
      .getRepository(UserRoleAssignment)
      .createQueryBuilder('assignment')
      .select('assignment.roleId', 'roleId')
      .addSelect('COUNT(DISTINCT assignment.userId)', 'userCount')
      .where('assignment.roleId IN (:...roleIds)', { roleIds })
      .andWhere('assignment.revokedAt IS NULL')
      .andWhere(
        '(assignment.expiresAt IS NULL OR assignment.expiresAt > :now)',
        { now: new Date() },
      )
      .groupBy('assignment.roleId')
      .getRawMany<{ roleId: string; userCount: string }>();

    return new Map(
      rows.map((row) => [row.roleId, Number(row.userCount)]),
    );
  }

  private async getActiveUserCount(
    roleId: string,
    manager: EntityManager,
  ): Promise<number> {
    const counts = await this.activeUserCounts([roleId], manager);
    return counts.get(roleId) ?? 0;
  }

  private async findRoleWithUsage(
    manager: EntityManager,
    roleId: string,
  ): Promise<RoleWithUsage> {
    const role = await manager.getRepository(Role).findOne({
      where: { id: roleId },
      relations: {
        permissions: {
          permission: true,
        },
      },
    });

    if (!role) {
      throw new NotFoundException('Role was not found after saving.');
    }

    return {
      ...role,
      activeUserCount: await this.getActiveUserCount(role.id, manager),
    };
  }
}
