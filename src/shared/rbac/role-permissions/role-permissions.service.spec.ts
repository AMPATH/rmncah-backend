import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';

import { RolePermissionsService } from './role-permissions.service.js';
import { RolePermission } from './entities/role-permission.entity.js';
import { Role } from '../roles/entities/role.entity.js';
import { Permission } from '../permissions/entities/permission.entity.js';
import { AuditService } from '../../audit/audit.service.js';
import { AuditModule } from '../../audit/enums/audit-module.enum.js';
import { SystemModule } from '../enum/system-module.enum.js';

describe('RolePermissionsService', () => {
  let service: RolePermissionsService;

  let rolePermissionRepository: {
    find: ReturnType<typeof vi.fn>;
    manager: { transaction: ReturnType<typeof vi.fn> };
  };
  let roleRepository: { findOne: ReturnType<typeof vi.fn> };
  let permissionRepository: Record<string, never>;
  let audit: { record: ReturnType<typeof vi.fn> };

  // Repositories handed out by the transaction manager.
  let txRoles: { findOne: ReturnType<typeof vi.fn> };
  let txPermissions: { find: ReturnType<typeof vi.fn> };
  let txLinks: {
    find: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let mockManager: { getRepository: ReturnType<typeof vi.fn> };

  const role = {
    id: 'role-id',
    code: 'FACILITY_CHAIR',
    module: SystemModule.MPDSR,
  };

  const permission = {
    id: 'permission-id',
    code: 'mpdsr.cases.read',
    module: SystemModule.MPDSR,
  };

  const assignments = [{ roleId: 'role-id', permissionId: 'permission-id' }];

  beforeEach(() => {
    txRoles = { findOne: vi.fn().mockResolvedValue(role) };
    txPermissions = { find: vi.fn().mockResolvedValue([permission]) };
    txLinks = {
      find: vi.fn().mockResolvedValue([]),
      create: vi.fn((value: unknown) => value),
      save: vi.fn(),
      delete: vi.fn().mockResolvedValue({ affected: 1 }),
    };

    const repositories = new Map<unknown, unknown>([
      [Role, txRoles],
      [Permission, txPermissions],
      [RolePermission, txLinks],
    ]);

    mockManager = {
      getRepository: vi.fn((entity: unknown) => repositories.get(entity)),
    };

    rolePermissionRepository = {
      find: vi.fn().mockResolvedValue(assignments),
      manager: {
        transaction: vi.fn((callback: (manager: unknown) => unknown) =>
          callback(mockManager),
        ),
      },
    };
    roleRepository = { findOne: vi.fn().mockResolvedValue(role) };
    permissionRepository = {};
    audit = { record: vi.fn().mockResolvedValue(undefined) };

    service = new RolePermissionsService(
      rolePermissionRepository as unknown as Repository<RolePermission>,
      roleRepository as unknown as Repository<Role>,
      permissionRepository as unknown as Repository<Permission>,
      audit as unknown as AuditService,
    );
  });

  describe('initialization', () => {
    it('should be defined', () => {
      expect(service).toBeDefined();
    });
  });

  describe('findRolePermissions', () => {
    it('should return permissions assigned to a role', async () => {
      await expect(service.findRolePermissions('role-id')).resolves.toEqual(
        assignments,
      );

      expect(rolePermissionRepository.find).toHaveBeenCalledWith({
        where: { roleId: 'role-id' },
        relations: { permission: true },
      });
    });

    it('should throw NotFoundException when the role does not exist', async () => {
      roleRepository.findOne.mockResolvedValue(null);

      await expect(service.findRolePermissions('role-id')).rejects.toThrow(
        NotFoundException,
      );

      expect(rolePermissionRepository.find).not.toHaveBeenCalled();
    });
  });

  describe('assignPermissions', () => {
    it('should assign new permissions and record an audit entry', async () => {
      const result = await service.assignPermissions(
        'role-id',
        { permissionIds: ['permission-id'] },
        'admin-1',
      );

      expect(result).toEqual(assignments);
      expect(txLinks.create).toHaveBeenCalledWith({
        roleId: 'role-id',
        permissionId: 'permission-id',
      });
      expect(txLinks.save).toHaveBeenCalledTimes(1);
      expect(txLinks.save).toHaveBeenCalledWith([
        { roleId: 'role-id', permissionId: 'permission-id' },
      ]);
      expect(audit.record).toHaveBeenCalledWith(
        {
          actorUserId: 'admin-1',
          module: AuditModule.RBAC,
          action: 'PERMISSIONS_GRANTED',
          entityType: 'ROLE',
          entityId: 'role-id',
          details: { permissionIds: ['permission-id'] },
        },
        mockManager,
      );
    });

    it('should record a null actor when none is supplied', async () => {
      await service.assignPermissions('role-id', {
        permissionIds: ['permission-id'],
      });

      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ actorUserId: null }),
        mockManager,
      );
    });

    it('should throw when the role does not exist', async () => {
      txRoles.findOne.mockResolvedValue(null);

      await expect(
        service.assignPermissions('role-id', {
          permissionIds: ['permission-id'],
        }),
      ).rejects.toThrow(NotFoundException);

      expect(txPermissions.find).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('should throw when no permission IDs are supplied', async () => {
      await expect(
        service.assignPermissions('role-id', { permissionIds: [] }),
      ).rejects.toThrow('At least one permission must be supplied.');

      expect(
        rolePermissionRepository.manager.transaction,
      ).not.toHaveBeenCalled();
      expect(txPermissions.find).not.toHaveBeenCalled();
    });

    it('should throw when a permission does not exist', async () => {
      txPermissions.find.mockResolvedValue([]);

      await expect(
        service.assignPermissions('role-id', {
          permissionIds: ['permission-id'],
        }),
      ).rejects.toThrow(NotFoundException);

      expect(txLinks.save).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('should reject permissions belonging to another module', async () => {
      txPermissions.find.mockResolvedValue([
        {
          id: 'permission-id',
          code: 'emonc.modules.read',
          module: SystemModule.EMONC,
        },
      ]);

      await expect(
        service.assignPermissions('role-id', {
          permissionIds: ['permission-id'],
        }),
      ).rejects.toThrow(BadRequestException);

      expect(txLinks.save).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('should ignore duplicate permission IDs in the request', async () => {
      await service.assignPermissions('role-id', {
        permissionIds: ['permission-id', 'permission-id'],
      });

      expect(txLinks.create).toHaveBeenCalledTimes(1);
      expect(txLinks.save).toHaveBeenCalledWith([
        { roleId: 'role-id', permissionId: 'permission-id' },
      ]);
    });

    it('should not create duplicate permission assignments', async () => {
      txLinks.find.mockResolvedValue([
        { roleId: 'role-id', permissionId: 'permission-id' },
      ]);

      const result = await service.assignPermissions('role-id', {
        permissionIds: ['permission-id'],
      });

      expect(result).toEqual(assignments);
      expect(txLinks.save).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });
  });

  describe('removePermission', () => {
    it('should remove a permission assignment and record an audit entry', async () => {
      await service.removePermission('role-id', 'permission-id', 'admin-1');

      expect(txLinks.delete).toHaveBeenCalledWith({
        roleId: 'role-id',
        permissionId: 'permission-id',
      });
      expect(audit.record).toHaveBeenCalledWith(
        {
          actorUserId: 'admin-1',
          module: AuditModule.RBAC,
          action: 'PERMISSIONS_REVOKED',
          entityType: 'ROLE',
          entityId: 'role-id',
          details: { permissionIds: ['permission-id'] },
        },
        mockManager,
      );
    });

    it('should throw when the role does not exist', async () => {
      txRoles.findOne.mockResolvedValue(null);

      await expect(
        service.removePermission('role-id', 'permission-id'),
      ).rejects.toThrow(NotFoundException);

      expect(txLinks.delete).not.toHaveBeenCalled();
    });

    it('should throw when the permission assignment does not exist', async () => {
      txLinks.delete.mockResolvedValue({ affected: 0 });

      await expect(
        service.removePermission('role-id', 'permission-id'),
      ).rejects.toThrow(NotFoundException);

      expect(audit.record).not.toHaveBeenCalled();
    });
  });
});
