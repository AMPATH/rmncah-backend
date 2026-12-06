import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import { UserPermissionsService } from './user-permissions.service.js';
import { User } from '../../users/entities/user.entity.js';
import { Permission } from '../permissions/entities/permission.entity.js';
import { UserOrganizationAssignment } from '../../user-organization-assignments/entities/user-organization-assignment.entity.js';
import { UserPermissionAssignment } from './entities/user-permission-assignment.entity.js';
import { SystemModule } from '../enum/system-module.enum.js';
import { AccountStatus } from '../../users/enum/users.enum.js';

describe('UserPermissionsService', () => {
  let service: UserPermissionsService;

  let userPermissionRepository: any;
  let userRepository: any;
  let audit: any;
  let manager: any;

  let users: any;
  let permissions: any;
  let organizationAssignments: any;
  let assignments: any;

  let organizationQuery: any;
  let existingGrantQuery: any;

  const targetUser = {
    id: 'target-user-id',
    status: AccountStatus.ACTIVE,
  };

  const platformPermission = {
    id: 'platform-permission-id',
    code: 'platform.permissions.read',
    module: SystemModule.PLATFORM,
  };

  const mpdsrPermission = {
    id: 'mpdsr-permission-id',
    code: 'mpdsr.reports.export',
    module: SystemModule.MPDSR,
  };

  const organizationAssignment = {
    id: 'organization-assignment-id',
    userId: targetUser.id,
  };

  const savedGrant = {
    id: 'grant-id',
    userId: targetUser.id,
    permissionId: platformPermission.id,
    organizationAssignmentId: null,
    grantedBy: 'admin-user-id',
    grantedAt: new Date(),
    expiresAt: null,
    revokedAt: null,
    revokedBy: null,
  };

  function createQueryBuilder(result: any = null) {
    const query = {
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      getOne: vi.fn().mockResolvedValue(result),
    };

    return query;
  }

  beforeEach(() => {
    organizationQuery = createQueryBuilder(organizationAssignment);
    existingGrantQuery = createQueryBuilder(null);

    users = {
      findOne: vi.fn().mockResolvedValue(targetUser),
    };

    permissions = {
      findOne: vi.fn().mockResolvedValue(platformPermission),
    };

    organizationAssignments = {
      createQueryBuilder: vi.fn().mockReturnValue(organizationQuery),
    };

    assignments = {
      createQueryBuilder: vi.fn().mockReturnValue(existingGrantQuery),
      create: vi.fn((value) => value),
      save: vi.fn().mockImplementation(async (value) => ({
        ...value,
        id: 'grant-id',
      })),
      findOne: vi.fn().mockResolvedValue(savedGrant),
    };

    manager = {
      getRepository: vi.fn((entity) => {
        if (entity === User) return users;
        if (entity === Permission) return permissions;
        if (entity === UserOrganizationAssignment) {
          return organizationAssignments;
        }
        if (entity === UserPermissionAssignment) return assignments;

        throw new Error(`Unexpected repository: ${entity?.name}`);
      }),
      transaction: undefined,
    };

    userPermissionRepository = {
      manager: {
        transaction: vi.fn(async (callback) => callback(manager)),
      },
      find: vi.fn().mockResolvedValue([]),
    };

    userRepository = {
      findOne: vi.fn().mockResolvedValue(targetUser),
    };

    audit = {
      record: vi.fn().mockResolvedValue(undefined),
    };

    service = new UserPermissionsService(
      userPermissionRepository,
      userRepository,
      audit,
    );
  });

  describe('grantPermission', () => {
    it('grants a PLATFORM permission without an organizational assignment', async () => {
      const result = await service.grantPermission(
        {
          userId: targetUser.id,
          permissionId: platformPermission.id,
        },
        'admin-user-id',
      );

      expect(result).toEqual(savedGrant);
      expect(assignments.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: targetUser.id,
          permissionId: platformPermission.id,
          organizationAssignmentId: null,
          grantedBy: 'admin-user-id',
          revokedAt: null,
          revokedBy: null,
        }),
      );
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'USER_PERMISSION_GRANTED',
          entityType: 'USER_PERMISSION_ASSIGNMENT',
          entityId: 'grant-id',
        }),
        manager,
      );
      expect(assignments.save).toHaveBeenCalledTimes(1);
    });

    it('grants an MPDSR permission within the target user active scope', async () => {
      permissions.findOne.mockResolvedValue(mpdsrPermission);

      const result = await service.grantPermission(
        {
          userId: targetUser.id,
          permissionId: mpdsrPermission.id,
          organizationAssignmentId: organizationAssignment.id,
        },
        'admin-user-id',
      );

      expect(result).toEqual(savedGrant);
      expect(organizationQuery.where).toHaveBeenCalled();
      expect(organizationQuery.andWhere).toHaveBeenCalledTimes(3);
      expect(assignments.create).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationAssignmentId: organizationAssignment.id,
        }),
      );
    });

    it('rejects a missing or inactive target user', async () => {
      users.findOne.mockResolvedValue(null);

      await expect(
        service.grantPermission(
          {
            userId: targetUser.id,
            permissionId: platformPermission.id,
          },
          'admin-user-id',
        ),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(assignments.save).not.toHaveBeenCalled();
    });

    it('rejects an unknown permission', async () => {
      permissions.findOne.mockResolvedValue(null);

      await expect(
        service.grantPermission(
          {
            userId: targetUser.id,
            permissionId: 'unknown-permission',
          },
          'admin-user-id',
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects a PLATFORM permission with an organizational assignment', async () => {
      await expect(
        service.grantPermission(
          {
            userId: targetUser.id,
            permissionId: platformPermission.id,
            organizationAssignmentId: organizationAssignment.id,
          },
          'admin-user-id',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(assignments.save).not.toHaveBeenCalled();
    });

    it('rejects an MPDSR permission without an organizational assignment', async () => {
      permissions.findOne.mockResolvedValue(mpdsrPermission);

      await expect(
        service.grantPermission(
          {
            userId: targetUser.id,
            permissionId: mpdsrPermission.id,
          },
          'admin-user-id',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects an organizational assignment that is not active or does not belong to the user', async () => {
      permissions.findOne.mockResolvedValue(mpdsrPermission);
      organizationQuery.getOne.mockResolvedValue(null);

      await expect(
        service.grantPermission(
          {
            userId: targetUser.id,
            permissionId: mpdsrPermission.id,
            organizationAssignmentId: organizationAssignment.id,
          },
          'admin-user-id',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects an expiry date that is not in the future', async () => {
      await expect(
        service.grantPermission(
          {
            userId: targetUser.id,
            permissionId: platformPermission.id,
            expiresAt: '2000-01-01T00:00:00.000Z',
          },
          'admin-user-id',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a duplicate active grant in the same scope', async () => {
      existingGrantQuery.getOne.mockResolvedValue(savedGrant);

      await expect(
        service.grantPermission(
          {
            userId: targetUser.id,
            permissionId: platformPermission.id,
          },
          'admin-user-id',
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(assignments.save).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });
  });

  describe('findUserPermissions', () => {
    it('returns direct grants and their administrative history', async () => {
      const history = [
        savedGrant,
        { ...savedGrant, id: 'revoked-grant', revokedAt: new Date() },
      ];

      userPermissionRepository.find.mockResolvedValue(history);

      const result = await service.findUserPermissions(targetUser.id);

      expect(result).toEqual(history);
      expect(userPermissionRepository.find).toHaveBeenCalledWith({
        where: { userId: targetUser.id },
        relations: {
          permission: true,
          organizationAssignment: true,
          grantedByUser: true,
          revokedByUser: true,
        },
        order: { grantedAt: 'DESC' },
      });
    });

    it('rejects an unknown user', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(
        service.findUserPermissions('unknown-user'),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(userPermissionRepository.find).not.toHaveBeenCalled();
    });
  });

  describe('revokePermission', () => {
    it('soft-revokes a grant and records the audit entry', async () => {
      const grant = {
        ...savedGrant,
        permission: platformPermission,
        revokedAt: null,
        revokedBy: null,
      };

      assignments.findOne
        .mockResolvedValueOnce(grant)
        .mockResolvedValueOnce({
          ...grant,
          revokedAt: expect.any(Date),
          revokedBy: 'admin-user-id',
        });

      await service.revokePermission('grant-id', 'admin-user-id');

      expect(grant.revokedAt).toBeInstanceOf(Date);
      expect(grant.revokedBy).toBe('admin-user-id');
      expect(assignments.save).toHaveBeenCalledWith(grant);
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'USER_PERMISSION_REVOKED',
          entityType: 'USER_PERMISSION_ASSIGNMENT',
          entityId: 'grant-id',
        }),
        manager,
      );
    });

    it('rejects an unknown grant', async () => {
      assignments.findOne.mockResolvedValue(null);

      await expect(
        service.revokePermission('unknown-grant', 'admin-user-id'),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(assignments.save).not.toHaveBeenCalled();
    });

    it('rejects a grant that has already been revoked', async () => {
      assignments.findOne.mockResolvedValue({
        ...savedGrant,
        permission: platformPermission,
        revokedAt: new Date(),
      });

      await expect(
        service.revokePermission('grant-id', 'admin-user-id'),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(assignments.save).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });
  });
});
