import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';
import type { AuthenticatedUser } from '../../../auth/interfaces/authenticated-user.interface.js';
import { PermissionsGuard } from '../authorization/guards/permissions.guard.js';

import { UserPermissionsController } from './user-permissions.controller.js';
import { UserPermissionsService } from './user-permissions.service.js';

describe('UserPermissionsController', () => {
  let controller: UserPermissionsController;

  const actingUser = { id: 'admin-user-id' } as AuthenticatedUser;

  const mockUserPermissionsService = {
    grantPermission: vi.fn(),
    findUserPermissions: vi.fn(),
    revokePermission: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [UserPermissionsController],
      providers: [
        {
          provide: UserPermissionsService,
          useValue: mockUserPermissionsService,
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: vi.fn().mockReturnValue(true) })
      .overrideGuard(PermissionsGuard)
      .useValue({ canActivate: vi.fn().mockReturnValue(true) })
      .compile();

    controller = module.get<UserPermissionsController>(
      UserPermissionsController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('grantPermission', () => {
    it('should grant a permission on behalf of the current user', async () => {
      const dto = { userId: 'user-1', permissionId: 'perm-1' } as never;
      const grant = { id: 'grant-1' };

      mockUserPermissionsService.grantPermission.mockResolvedValue(grant);

      await expect(
        controller.grantPermission(dto, actingUser),
      ).resolves.toEqual(grant);

      expect(mockUserPermissionsService.grantPermission).toHaveBeenCalledWith(
        dto,
        'admin-user-id',
      );
    });
  });

  describe('findUserPermissions', () => {
    it('should return the grants for a user', async () => {
      const grants = [{ id: 'grant-1' }];

      mockUserPermissionsService.findUserPermissions.mockResolvedValue(grants);

      await expect(controller.findUserPermissions('user-1')).resolves.toEqual(
        grants,
      );

      expect(
        mockUserPermissionsService.findUserPermissions,
      ).toHaveBeenCalledWith('user-1');
    });
  });

  describe('revokePermission', () => {
    it('should revoke a grant on behalf of the current user', async () => {
      const revoked = { id: 'grant-1' };

      mockUserPermissionsService.revokePermission.mockResolvedValue(revoked);

      await expect(
        controller.revokePermission('grant-1', actingUser),
      ).resolves.toEqual(revoked);

      expect(mockUserPermissionsService.revokePermission).toHaveBeenCalledWith(
        'grant-1',
        'admin-user-id',
      );
    });
  });
});
