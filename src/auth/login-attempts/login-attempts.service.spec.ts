import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';

import { User } from '../../shared/users/entities/user.entity.js';
import { LoginAttemptsService } from './login-attempts.service.js';

describe('LoginAttemptsService', () => {
  let service: LoginAttemptsService;

  const now = new Date('2026-12-09T07:00:00.000Z');

  const userRepositoryMock = {
    findOne: vi.fn(),
    update: vi.fn(),
  };

  const managerMock = {
    getRepository: vi.fn().mockReturnValue(userRepositoryMock),
  };

  const dataSourceMock = {
    transaction: vi.fn(
      async (callback: (manager: typeof managerMock) => Promise<unknown>) =>
        callback(managerMock),
    ),
    getRepository: vi.fn().mockReturnValue(userRepositoryMock),
  };

  const configServiceMock = {
    get: vi.fn((_name: string, fallback: number) => fallback),
  };

  const makeUser = (overrides: Partial<User> = {}): User =>
    ({
      id: 'user-1',
      failedLoginAttempts: 0,
      lastFailedLoginAt: null,
      lockedUntil: null,
      ...overrides,
    }) as User;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(now);

    userRepositoryMock.findOne.mockResolvedValue(makeUser());
    userRepositoryMock.update.mockResolvedValue({ affected: 1 });

    managerMock.getRepository.mockReturnValue(userRepositoryMock);
    dataSourceMock.getRepository.mockReturnValue(userRepositoryMock);

    configServiceMock.get.mockImplementation(
      (_name: string, fallback: number) => fallback,
    );

    service = new LoginAttemptsService(
      dataSourceMock as unknown as DataSource,
      configServiceMock as unknown as ConfigService,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('isLocked', () => {
    it('returns false when the account has no lockout timestamp', () => {
      expect(service.isLocked({ lockedUntil: null })).toBe(false);
    });

    it('returns true while the lockout timestamp is in the future', () => {
      expect(
        service.isLocked({
          lockedUntil: new Date(now.getTime() + 60_000),
        }),
      ).toBe(true);
    });

    it('returns false when the lockout has expired', () => {
      expect(
        service.isLocked({
          lockedUntil: new Date(now.getTime() - 1),
        }),
      ).toBe(false);
    });
  });

  describe('registerFailure', () => {
    it('starts the failed-attempt counter at one', async () => {
      const result = await service.registerFailure('user-1');

      expect(result.attempts).toBe(1);
      expect(result.lockedNow).toBe(false);
      expect(result.lockedUntil).toBeNull();

      expect(userRepositoryMock.update).toHaveBeenCalledWith(
        { id: 'user-1' },
        {
          failedLoginAttempts: 1,
          lastFailedLoginAt: now,
          lockedUntil: null,
        },
      );
    });

    it('increments attempts within the configured time window', async () => {
      userRepositoryMock.findOne.mockResolvedValue(
        makeUser({
          failedLoginAttempts: 3,
          lastFailedLoginAt: new Date(now.getTime() - 60_000),
        }),
      );

      const result = await service.registerFailure('user-1');

      expect(result.attempts).toBe(4);
      expect(result.lockedNow).toBe(false);
    });

    it('resets the counter when the attempt window has elapsed', async () => {
      userRepositoryMock.findOne.mockResolvedValue(
        makeUser({
          failedLoginAttempts: 4,
          lastFailedLoginAt: new Date(now.getTime() - 16 * 60_000),
        }),
      );

      const result = await service.registerFailure('user-1');

      expect(result.attempts).toBe(1);
      expect(result.lockedNow).toBe(false);
    });

    it('locks the account on the fifth failed attempt', async () => {
      userRepositoryMock.findOne.mockResolvedValue(
        makeUser({
          failedLoginAttempts: 4,
          lastFailedLoginAt: new Date(now.getTime() - 60_000),
        }),
      );

      const result = await service.registerFailure('user-1');

      expect(result.attempts).toBe(5);
      expect(result.lockedNow).toBe(true);
      expect(result.lockedUntil).toEqual(new Date(now.getTime() + 15 * 60_000));
    });

    it('starts a fresh counter after an expired account lockout', async () => {
      userRepositoryMock.findOne.mockResolvedValue(
        makeUser({
          failedLoginAttempts: 5,
          lastFailedLoginAt: new Date(now.getTime() - 60_000),
          lockedUntil: new Date(now.getTime() - 1),
        }),
      );

      const result = await service.registerFailure('user-1');

      expect(result.attempts).toBe(1);
      expect(result.lockedNow).toBe(false);
      expect(result.lockedUntil).toBeNull();
    });

    it('uses a pessimistic write lock when reading the account', async () => {
      await service.registerFailure('user-1');

      expect(userRepositoryMock.findOne).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        lock: { mode: 'pessimistic_write' },
      });
    });

    it('returns a neutral outcome if the user no longer exists', async () => {
      userRepositoryMock.findOne.mockResolvedValue(null);

      const result = await service.registerFailure('missing-user');

      expect(result).toEqual({
        attempts: 0,
        lockedNow: false,
        lockedUntil: null,
      });
      expect(userRepositoryMock.update).not.toHaveBeenCalled();
    });
  });

  describe('resetIfNotLocked', () => {
    it('clears failed-login fields when the account is not locked', async () => {
      const result = await service.resetIfNotLocked('user-1');

      expect(result).toEqual({ allowed: true, lockedUntil: null });
      expect(dataSourceMock.transaction).toHaveBeenCalledTimes(1);
      expect(managerMock.getRepository).toHaveBeenCalledWith(User);

      expect(userRepositoryMock.findOne).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        lock: { mode: 'pessimistic_write' },
      });

      expect(userRepositoryMock.update).toHaveBeenCalledWith(
        { id: 'user-1' },
        {
          failedLoginAttempts: 0,
          lastFailedLoginAt: null,
          lockedUntil: null,
        },
      );
    });

    it('does not clear counters when a concurrent request has locked the account', async () => {
      const lockedUntil = new Date(now.getTime() + 15 * 60_000);
      userRepositoryMock.findOne.mockResolvedValue(
        makeUser({ lockedUntil }),
      );

      const result = await service.resetIfNotLocked('user-1');

      expect(result).toEqual({ allowed: false, lockedUntil });
      expect(userRepositoryMock.update).not.toHaveBeenCalled();
    });

    it('does not update anything if the user no longer exists', async () => {
      userRepositoryMock.findOne.mockResolvedValue(null);

      const result = await service.resetIfNotLocked('missing-user');

      expect(result).toEqual({ allowed: false, lockedUntil: null });
      expect(dataSourceMock.transaction).toHaveBeenCalledTimes(1);
      expect(userRepositoryMock.update).not.toHaveBeenCalled();
    });
  });
});
