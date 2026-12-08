import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { RolePermission } from './entities/role-permission.entity.js';
import { Role } from '../roles/entities/role.entity.js';
import { Permission } from '../permissions/entities/permission.entity.js';

import { AssignPermissionsDto } from './dto/assign-permissions.dto.js';
import { ReplacePermissionsDto } from './dto/replace-permissions.dto.js';
import { AuditService } from '../../audit/audit.service.js';
import { AuditModule } from '../../audit/enums/audit-module.enum.js';

@Injectable()
export class RolePermissionsService {
  constructor(
    @InjectRepository(RolePermission)
    private readonly rolePermissionRepository: Repository<RolePermission>,

    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,

    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,

    private readonly audit: AuditService,
  ) {}

  /**
   * Retrieve all permissions assigned to a role.
   */
  async findRolePermissions(roleId: string): Promise<RolePermission[]> {
    const role = await this.roleRepository.findOne({
      where: { id: roleId },
    });

    if (!role) {
      throw new NotFoundException('Role not found.');
    }

    return this.rolePermissionRepository.find({
      where: { roleId },
      relations: { permission: true },
    });
  }

  /**
   * Assign permissions to a role.
   *
   * A role can only receive permissions belonging to its module.
   * Existing assignments are preserved and duplicates are ignored.
   */
  async assignPermissions(
    roleId: string,
    dto: AssignPermissionsDto,
    actorUserId: string | null = null,
  ): Promise<RolePermission[]> {
    const permissionIds = [...new Set(dto.permissionIds)];

    if (permissionIds.length === 0) {
      throw new BadRequestException(
        'At least one permission must be supplied.',
      );
    }

    await this.rolePermissionRepository.manager.transaction(async (manager) => {
      const role = await manager.getRepository(Role).findOne({
        where: { id: roleId },
      });

      if (!role) {
        throw new NotFoundException('Role not found.');
      }

      const permissions = await manager.getRepository(Permission).find({
        where: { id: In(permissionIds) },
      });

      if (permissions.length !== permissionIds.length) {
        throw new NotFoundException('One or more permissions were not found.');
      }

      if (permissions.some((permission) => permission.module !== role.module)) {
        throw new BadRequestException(
          `Role "${role.code}" belongs to the ${role.module} module and cannot receive permissions from another module.`,
        );
      }

      const links = manager.getRepository(RolePermission);
      const existing = await links.find({
        where: { roleId, permissionId: In(permissionIds) },
      });

      const existingIds = new Set(
        existing.map((item) => item.permissionId),
      );

      const added = permissionIds.filter((id) => !existingIds.has(id));

      if (added.length > 0) {
        await links.save(
          added.map((permissionId) =>
            links.create({ roleId, permissionId }),
          ),
        );

        await this.audit.record(
          {
            actorUserId,
            module: AuditModule.RBAC,
            action: 'PERMISSIONS_GRANTED',
            entityType: 'ROLE',
            entityId: roleId,
            details: { permissionIds: added },
          },
          manager,
        );
      }
    });

    return this.findRolePermissions(roleId);
  }

  /**
   * Replace a role's permissions with exactly the supplied set.
   * Grants and revocations, together with the audit entry, are transactional.
   */
  async replacePermissions(
    roleId: string,
    dto: ReplacePermissionsDto,
    actorUserId: string | null = null,
  ): Promise<RolePermission[]> {
    const permissionIds = [...new Set(dto.permissionIds)];

    await this.rolePermissionRepository.manager.transaction(async (manager) => {
      const role = await manager.getRepository(Role).findOne({
        where: { id: roleId },
      });

      if (!role) {
        throw new NotFoundException('Role not found.');
      }

      const permissions = permissionIds.length
        ? await manager.getRepository(Permission).find({
            where: { id: In(permissionIds) },
          })
        : [];

      if (permissions.length !== permissionIds.length) {
        throw new NotFoundException('One or more permissions were not found.');
      }

      if (permissions.some((permission) => permission.module !== role.module)) {
        throw new BadRequestException(
          `Role "${role.code}" belongs to the ${role.module} module and cannot receive permissions from another module.`,
        );
      }

      const links = manager.getRepository(RolePermission);
      const existing = await links.find({ where: { roleId } });

      const wantedIds = new Set(permissionIds);
      const existingIds = new Set(
        existing.map((item) => item.permissionId),
      );

      const removed = existing.filter(
        (item) => !wantedIds.has(item.permissionId),
      );
      const added = permissionIds.filter((id) => !existingIds.has(id));

      if (removed.length > 0) {
        await links.remove(removed);
      }

      if (added.length > 0) {
        await links.save(
          added.map((permissionId) =>
            links.create({ roleId, permissionId }),
          ),
        );
      }

      if (removed.length > 0 || added.length > 0) {
        await this.audit.record(
          {
            actorUserId,
            module: AuditModule.RBAC,
            action: 'PERMISSIONS_REPLACED',
            entityType: 'ROLE',
            entityId: roleId,
            details: {
              granted: added,
              revoked: removed.map((item) => item.permissionId),
            },
          },
          manager,
        );
      }
    });

    return this.findRolePermissions(roleId);
  }

  /**
   * Remove a permission assignment without deleting the permission or role.
   */
  async removePermission(
    roleId: string,
    permissionId: string,
    actorUserId: string | null = null,
  ): Promise<void> {
    await this.rolePermissionRepository.manager.transaction(async (manager) => {
      const role = await manager.getRepository(Role).findOne({
        where: { id: roleId },
      });

      if (!role) {
        throw new NotFoundException('Role not found.');
      }

      const links = manager.getRepository(RolePermission);
      const result = await links.delete({ roleId, permissionId });

      if (result.affected === 0) {
        throw new NotFoundException(
          'Permission assignment not found for this role.',
        );
      }

      await this.audit.record(
        {
          actorUserId,
          module: AuditModule.RBAC,
          action: 'PERMISSIONS_REVOKED',
          entityType: 'ROLE',
          entityId: roleId,
          details: { permissionIds: [permissionId] },
        },
        manager,
      );
    });
  }

}
