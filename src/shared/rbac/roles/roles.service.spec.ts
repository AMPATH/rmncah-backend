import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';

import { Role } from './entities/role.entity.js';
import { RolesService } from './roles.service.js';
import { AuditService } from '../../audit/audit.service.js';
import { AuditModule } from '../../audit/enums/audit-module.enum.js';
import { Permission } from '../permissions/entities/permission.entity.js';
import { RolePermission } from '../role-permissions/entities/role-permission.entity.js';
import { SystemModule } from '../enum/system-module.enum.js';
import { UserRoleAssignment } from '../user-role-assignments/entities/user-role-assignment.entity.js';

describe('RolesService', () => {
  let service: RolesService;

  let mockRoleRepository: {
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
  let mockRolePermissionRepository: {
    save: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let mockAssignmentRepository: { count: ReturnType<typeof vi.fn> };
  let mockManager: { getRepository: ReturnType<typeof vi.fn> };
  let mockDataSource: {
    manager: unknown;
    transaction: ReturnType<typeof vi.fn>;
  };
  let mockRbacAuditService: { record: ReturnType<typeof vi.fn> };

  // Private helpers are stubbed so these tests cover the service's own
  // behaviour (transactions, guards, audit records), not the helper rules.
  type Internals = {
    activeUserCounts: (...args: unknown[]) => Promise<Map<string, number>>;
    getActiveUserCount: (...args: unknown[]) => Promise<number>;
    findRoleWithUsage: (...args: unknown[]) => Promise<unknown>;
    validateScope: (...args: unknown[]) => void;
    validatePermissions: (...args: unknown[]) => Promise<unknown[]>;
  };
  const internals = () => service as unknown as Internals;

  beforeEach(() => {
    mockRoleRepository = {
      find: vi.fn(),
      findOne: vi.fn(),
      save: vi.fn(),
      create: vi.fn((value: unknown) => value),
    };
    mockRolePermissionRepository = {
      save: vi.fn(),
      create: vi.fn((value: unknown) => value),
      delete: vi.fn(),
    };
    mockAssignmentRepository = { count: vi.fn().mockResolvedValue(0) };

    const repositories = new Map<unknown, unknown>([
      [Role, mockRoleRepository],
      [Permission, {}],
      [RolePermission, mockRolePermissionRepository],
      [UserRoleAssignment, mockAssignmentRepository],
    ]);

    mockManager = {
      getRepository: vi.fn((entity: unknown) => repositories.get(entity)),
    };
    mockDataSource = {
      manager: mockManager,
      transaction: vi.fn((callback: (manager: unknown) => unknown) =>
        callback(mockManager),
      ),
    };
    mockRbacAuditService = { record: vi.fn().mockResolvedValue(undefined) };

    service = new RolesService(
      mockDataSource as unknown as DataSource,
      mockRbacAuditService as unknown as AuditService,
      mockRoleRepository as unknown as Repository<Role>,
    );

    vi.spyOn(internals(), 'activeUserCounts').mockResolvedValue(new Map());
    vi.spyOn(internals(), 'getActiveUserCount').mockResolvedValue(0);
    vi.spyOn(internals(), 'findRoleWithUsage').mockImplementation(
      async (_manager: unknown, roleId: unknown) => ({
        id: roleId,
        activeUserCount: 0,
      }),
    );
    vi.spyOn(internals(), 'validateScope').mockImplementation(() => undefined);
    vi.spyOn(internals(), 'validatePermissions').mockResolvedValue([]);
  });

  describe('findAll', () => {
    it('should return all active roles with permissions and user counts', async () => {
      const roles = [
        {
          id: '1',
          code: 'FACILITY_REPORTER',
          module: SystemModule.MPDSR,
          isActive: true,
          permissions: [],
        },
        {
          id: '2',
          code: 'MENTOR',
          module: SystemModule.EMONC,
          isActive: true,
          permissions: [],
        },
      ];

      mockRoleRepository.find.mockResolvedValue(roles);
      vi.spyOn(internals(), 'activeUserCounts').mockResolvedValue(
        new Map([['1', 4]]),
      );

      const result = await service.findAll();

      expect(result).toEqual([
        { ...roles[0], activeUserCount: 4 },
        { ...roles[1], activeUserCount: 0 },
      ]);
      expect(mockRoleRepository.find).toHaveBeenCalledWith({
        where: { isActive: true },
        relations: { permissions: { permission: true } },
        order: { module: 'ASC', name: 'ASC' },
      });
    });

    it('should filter active roles by module', async () => {
      const roles = [
        {
          id: '1',
          code: 'FACILITY_REPORTER',
          module: SystemModule.MPDSR,
          isActive: true,
          permissions: [],
        },
      ];

      mockRoleRepository.find.mockResolvedValue(roles);

      const result = await service.findAll(SystemModule.MPDSR);

      expect(result).toEqual([{ ...roles[0], activeUserCount: 0 }]);
      expect(mockRoleRepository.find).toHaveBeenCalledWith({
        where: { module: SystemModule.MPDSR, isActive: true },
        relations: { permissions: { permission: true } },
        order: { module: 'ASC', name: 'ASC' },
      });
    });

    it('should include inactive roles when requested', async () => {
      mockRoleRepository.find.mockResolvedValue([]);

      await service.findAll(undefined, true);

      expect(mockRoleRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: {} }),
      );
    });
  });

  describe('findByCode', () => {
    it('should return the role with permissions and its active user count', async () => {
      const role = {
        id: '1',
        code: 'FACILITY_REPORTER',
        isActive: true,
        permissions: [],
      };

      mockRoleRepository.findOne.mockResolvedValue(role);
      vi.spyOn(internals(), 'getActiveUserCount').mockResolvedValue(3);

      const result = await service.findByCode('FACILITY_REPORTER');

      expect(result).toEqual({ ...role, activeUserCount: 3 });
      expect(mockRoleRepository.findOne).toHaveBeenCalledWith({
        where: { code: 'FACILITY_REPORTER' },
        relations: { permissions: { permission: true } },
      });
    });

    it('should return null when role is not found', async () => {
      mockRoleRepository.findOne.mockResolvedValue(null);

      await expect(service.findByCode('UNKNOWN_ROLE')).resolves.toBeNull();
    });
  });

  describe('create', () => {
    const dto = {
      code: 'NEW_ROLE',
      name: '  New Role  ',
      description: 'A new role',
      module: SystemModule.MPDSR,
      scopeType: 'ORGANIZATIONAL',
      organizationLevel: null,
      permissionIds: ['perm-1'],
    } as never;

    it('should reject a role code that is already in use', async () => {
      mockRoleRepository.findOne.mockResolvedValue({ id: 'existing' });

      await expect(service.create(dto, 'admin-1')).rejects.toThrow(
        ConflictException,
      );

      expect(mockRoleRepository.save).not.toHaveBeenCalled();
      expect(mockRbacAuditService.record).not.toHaveBeenCalled();
    });

    it('should create the role, map its permissions and record an audit entry', async () => {
      mockRoleRepository.findOne.mockResolvedValue(null);
      mockRoleRepository.save.mockResolvedValue({
        id: 'role-1',
        code: 'NEW_ROLE',
        module: SystemModule.MPDSR,
        scopeType: 'ORGANIZATIONAL',
        organizationLevel: null,
      });
      vi.spyOn(internals(), 'validatePermissions').mockResolvedValue([
        { id: 'perm-1' },
      ]);

      await service.create(dto, 'admin-1');

      expect(mockRoleRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'NEW_ROLE', name: 'New Role' }),
      );
      expect(mockRolePermissionRepository.save).toHaveBeenCalledWith([
        { roleId: 'role-1', permissionId: 'perm-1' },
      ]);
      expect(mockRbacAuditService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: 'admin-1',
          module: AuditModule.RBAC,
          action: 'ROLE_CREATED',
          entityType: 'ROLE',
          entityId: 'role-1',
        }),
        mockManager,
      );
    });
  });

  describe('update', () => {
    const existingRole = () => ({
      id: 'role-1',
      code: 'MENTOR',
      name: 'Mentor',
      description: null,
      module: SystemModule.MPDSR,
      scopeType: 'ORGANIZATIONAL',
      organizationLevel: null,
      isActive: true,
    });

    it('should throw when the role does not exist', async () => {
      mockRoleRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update('MISSING', { name: 'X' } as never, 'admin-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should do nothing when the update has no fields', async () => {
      mockRoleRepository.findOne.mockResolvedValue(existingRole());

      await service.update('MENTOR', {} as never, 'admin-1');

      expect(mockRoleRepository.save).not.toHaveBeenCalled();
      expect(mockRbacAuditService.record).not.toHaveBeenCalled();
    });

    it('should block scope changes once assignments exist', async () => {
      mockRoleRepository.findOne.mockResolvedValue(existingRole());
      mockAssignmentRepository.count.mockResolvedValue(2);

      await expect(
        service.update(
          'MENTOR',
          { module: SystemModule.EMONC } as never,
          'admin-1',
        ),
      ).rejects.toThrow(ConflictException);

      expect(mockRoleRepository.save).not.toHaveBeenCalled();
    });

    it('should update the name and record which fields changed', async () => {
      mockRoleRepository.findOne.mockResolvedValue(existingRole());

      await service.update(
        'MENTOR',
        { name: '  Senior Mentor ' } as never,
        'admin-1',
      );

      expect(mockRoleRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Senior Mentor' }),
      );
      expect(mockRolePermissionRepository.delete).not.toHaveBeenCalled();
      expect(mockRbacAuditService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: 'admin-1',
          module: AuditModule.RBAC,
          action: 'ROLE_UPDATED',
          entityId: 'role-1',
          details: expect.objectContaining({
            updatedFields: ['name'],
            permissionIds: null,
          }),
        }),
        mockManager,
      );
    });

    it('should replace the permission set when permissionIds are given', async () => {
      mockRoleRepository.findOne.mockResolvedValue(existingRole());
      vi.spyOn(internals(), 'validatePermissions').mockResolvedValue([
        { id: 'perm-9' },
      ]);

      await service.update(
        'MENTOR',
        { permissionIds: ['perm-9'] } as never,
        'admin-1',
      );

      expect(mockRolePermissionRepository.delete).toHaveBeenCalledWith({
        roleId: 'role-1',
      });
      expect(mockRolePermissionRepository.save).toHaveBeenCalledWith([
        { roleId: 'role-1', permissionId: 'perm-9' },
      ]);
    });
  });

  describe('deactivate', () => {
    it('should throw when the role does not exist', async () => {
      mockRoleRepository.findOne.mockResolvedValue(null);

      await expect(service.deactivate('MISSING', 'admin-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should never deactivate SYSTEM_ADMIN', async () => {
      mockRoleRepository.findOne.mockResolvedValue({
        id: 'role-0',
        code: 'SYSTEM_ADMIN',
        isActive: true,
      });

      await expect(
        service.deactivate('SYSTEM_ADMIN', 'admin-1'),
      ).rejects.toThrow(BadRequestException);

      expect(mockRoleRepository.save).not.toHaveBeenCalled();
    });

    it('should not record an audit entry for an already inactive role', async () => {
      mockRoleRepository.findOne.mockResolvedValue({
        id: 'role-1',
        code: 'MENTOR',
        isActive: false,
      });

      await service.deactivate('MENTOR', 'admin-1');

      expect(mockRoleRepository.save).not.toHaveBeenCalled();
      expect(mockRbacAuditService.record).not.toHaveBeenCalled();
    });

    it('should deactivate an active role and record it', async () => {
      mockRoleRepository.findOne.mockResolvedValue({
        id: 'role-1',
        code: 'MENTOR',
        isActive: true,
      });

      await service.deactivate('MENTOR', 'admin-1');

      expect(mockRoleRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'role-1', isActive: false }),
      );
      expect(mockRbacAuditService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: 'admin-1',
          module: AuditModule.RBAC,
          action: 'ROLE_DEACTIVATED',
          entityId: 'role-1',
        }),
        mockManager,
      );
    });
  });

  describe('activate', () => {
    it('should throw when the role does not exist', async () => {
      mockRoleRepository.findOne.mockResolvedValue(null);

      await expect(service.activate('MISSING', 'admin-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should not record an audit entry for an already active role', async () => {
      mockRoleRepository.findOne.mockResolvedValue({
        id: 'role-1',
        code: 'MENTOR',
        isActive: true,
      });

      await service.activate('MENTOR', 'admin-1');

      expect(mockRoleRepository.save).not.toHaveBeenCalled();
      expect(mockRbacAuditService.record).not.toHaveBeenCalled();
    });

    it('should activate an inactive role and record it', async () => {
      mockRoleRepository.findOne.mockResolvedValue({
        id: 'role-1',
        code: 'MENTOR',
        isActive: false,
      });

      await service.activate('MENTOR', 'admin-1');

      expect(mockRoleRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'role-1', isActive: true }),
      );
      expect(mockRbacAuditService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: 'admin-1',
          module: AuditModule.RBAC,
          action: 'ROLE_ACTIVATED',
          entityId: 'role-1',
        }),
        mockManager,
      );
    });
  });
});
