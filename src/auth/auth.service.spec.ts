import { UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, beforeEach, vi } from 'vitest';

import { AuthService } from './auth.service.js';
import { AccountStatus } from '../shared/users/enum/users.enum.js';
import { AuditAction } from '../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../shared/audit/enums/audit-module.enum.js';
import { AuditStatus } from '../shared/audit/enums/audit-status.enum.js';

describe('AuthService login security', () => {
  const user = {
    id: 'user-123',
    firstName: 'Test',
    lastName: 'User',
    email: 'test@example.com',
    passwordHash: 'argon2-secret-hash',
    status: AccountStatus.ACTIVE,
    mustChangePassword: false,
    failedLoginAttempts: 0,
    lastFailedLoginAt: null,
    lockedUntil: null,
  };

  let authService: AuthService;
  let usersService: {
    findByEmailWithPassword: ReturnType<typeof vi.fn>;
    updateLastLogin: ReturnType<typeof vi.fn>;
  };
  let passwordService: {
    verify: ReturnType<typeof vi.fn>;
    hash: ReturnType<typeof vi.fn>;
  };
  let jwtService: {
    signAsync: ReturnType<typeof vi.fn>;
  };
  let sessionsService: {
    createSession: ReturnType<typeof vi.fn>;
  };
  let invitationsService: Record<string, never>;
  let audit: {
    recordSafe: ReturnType<typeof vi.fn>;
  };
  let loginAttemptsService: {
    isLocked: ReturnType<typeof vi.fn>;
    registerFailure: ReturnType<typeof vi.fn>;
    resetIfNotLocked: ReturnType<typeof vi.fn>;
  };

  const loginDto = {
    email: 'test@example.com',
    password: 'Correct-Password-123!',
  };

  beforeEach(() => {
    vi.clearAllMocks();

    usersService = {
      findByEmailWithPassword: vi.fn().mockResolvedValue({ ...user }),
      updateLastLogin: vi.fn().mockResolvedValue(undefined),
    };

    passwordService = {
      verify: vi.fn().mockResolvedValue(true),
      hash: vi.fn().mockResolvedValue('dummy-hash'),
    };

    jwtService = {
      signAsync: vi.fn().mockResolvedValue('access-token'),
    };

    sessionsService = {
      createSession: vi.fn().mockResolvedValue({
        session: { id: 'session-123' },
        refreshToken: 'refresh-token',
      }),
    };

    invitationsService = {};

    audit = {
      recordSafe: vi.fn().mockResolvedValue(undefined),
    };

    loginAttemptsService = {
      isLocked: vi.fn().mockReturnValue(false),
      registerFailure: vi.fn().mockResolvedValue({
        attempts: 1,
        lockedNow: false,
        lockedUntil: null,
      }),
      resetIfNotLocked: vi.fn().mockResolvedValue({
        allowed: true,
        lockedUntil: null,
      }),
    };

    authService = new AuthService(
      usersService as never,
      passwordService as never,
      jwtService as never,
      sessionsService as never,
      invitationsService as never,
      audit as never,
      loginAttemptsService as never,
    );
  });

  async function expectGenericLoginFailure(
    promise: Promise<unknown>,
  ): Promise<void> {
    await expect(promise).rejects.toThrow(
      new UnauthorizedException('Invalid email or password'),
    );
  }

  it('rejects unknown accounts with a generic error and performs password work', async () => {
    usersService.findByEmailWithPassword.mockResolvedValue(null);

    await expectGenericLoginFailure(authService.login(loginDto));

    expect(passwordService.hash).toHaveBeenCalledWith(loginDto.password);
    expect(passwordService.verify).not.toHaveBeenCalled();
    expect(sessionsService.createSession).not.toHaveBeenCalled();

    expect(audit.recordSafe).toHaveBeenCalledWith(
      expect.objectContaining({
        module: AuditModule.AUTH,
        action: AuditAction.LOGIN_FAILED,
        status: AuditStatus.FAILURE,
        metadata: { reason: 'ACCOUNT_NOT_FOUND' },
      }),
    );
  });

  it('rejects inactive accounts with the same generic error', async () => {
    usersService.findByEmailWithPassword.mockResolvedValue({
      ...user,
      status: AccountStatus.INACTIVE,
    });

    await expectGenericLoginFailure(authService.login(loginDto));

    expect(passwordService.verify).toHaveBeenCalledWith(
      user.passwordHash,
      loginDto.password,
    );
    expect(sessionsService.createSession).not.toHaveBeenCalled();

    expect(audit.recordSafe).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.LOGIN_FAILED,
        metadata: { reason: 'ACCOUNT_NOT_ACTIVE' },
      }),
    );
  });

  it('rejects passwordless accounts without creating a session', async () => {
    usersService.findByEmailWithPassword.mockResolvedValue({
      ...user,
      passwordHash: null,
    });

    await expectGenericLoginFailure(authService.login(loginDto));

    expect(passwordService.hash).toHaveBeenCalledWith(loginDto.password);
    expect(sessionsService.createSession).not.toHaveBeenCalled();
  });

  it('rejects locked accounts without verifying the submitted password', async () => {
    const lockedUntil = new Date(Date.now() + 15 * 60_000);

    usersService.findByEmailWithPassword.mockResolvedValue({
      ...user,
      lockedUntil,
    });
    loginAttemptsService.isLocked.mockReturnValue(true);

    await expectGenericLoginFailure(authService.login(loginDto));

    expect(passwordService.verify).not.toHaveBeenCalled();
    expect(loginAttemptsService.registerFailure).not.toHaveBeenCalled();
    expect(sessionsService.createSession).not.toHaveBeenCalled();

    expect(audit.recordSafe).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.LOGIN_FAILED,
        metadata: {
          reason: 'ACCOUNT_LOCKED',
          lockedUntil: lockedUntil.toISOString(),
        },
      }),
    );
  });

  it('increments the failed-login counter for an incorrect password', async () => {
    passwordService.verify.mockResolvedValue(false);
    loginAttemptsService.registerFailure.mockResolvedValue({
      attempts: 2,
      lockedNow: false,
      lockedUntil: null,
    });

    await expectGenericLoginFailure(authService.login(loginDto));

    expect(loginAttemptsService.registerFailure).toHaveBeenCalledWith(
      user.id,
    );
    expect(loginAttemptsService.resetIfNotLocked).not.toHaveBeenCalled();
    expect(sessionsService.createSession).not.toHaveBeenCalled();

    expect(audit.recordSafe).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.LOGIN_FAILED,
        metadata: {
          reason: 'INVALID_PASSWORD',
          attempts: 2,
          lockedUntil: null,
        },
      }),
    );
  });

  it('records the fifth failed attempt as an account lockout', async () => {
    passwordService.verify.mockResolvedValue(false);

    const lockedUntil = new Date(Date.now() + 15 * 60_000);

    loginAttemptsService.registerFailure.mockResolvedValue({
      attempts: 5,
      lockedNow: true,
      lockedUntil,
    });

    await expectGenericLoginFailure(authService.login(loginDto));

    expect(loginAttemptsService.registerFailure).toHaveBeenCalledWith(
      user.id,
    );

    expect(audit.recordSafe).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.LOGIN_FAILED,
        description: 'Login failed: account locked after repeated failures',
        metadata: {
          reason: 'ACCOUNT_LOCKED',
          attempts: 5,
          lockedUntil: lockedUntil.toISOString(),
        },
      }),
    );

    expect(sessionsService.createSession).not.toHaveBeenCalled();
  });

  it('resets failed attempts and creates a session after successful authentication', async () => {
    const result = await authService.login(
      loginDto,
      '192.0.2.10',
      'Test browser',
    );

    expect(passwordService.verify).toHaveBeenCalledWith(
      user.passwordHash,
      loginDto.password,
    );
    expect(loginAttemptsService.resetIfNotLocked).toHaveBeenCalledWith(user.id);
    expect(usersService.updateLastLogin).toHaveBeenCalledWith(user.id);

    expect(sessionsService.createSession).toHaveBeenCalledWith(
      user.id,
      '192.0.2.10',
      'Test browser',
    );

    expect(jwtService.signAsync).toHaveBeenCalledWith({
      sub: user.id,
      sid: 'session-123',
    });

    expect(result).toEqual({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      tokenType: 'Bearer',
      expiresIn: 900,
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        status: AccountStatus.ACTIVE,
        mustChangePassword: false,
      },
    });

    expect(audit.recordSafe).toHaveBeenCalledWith(
      expect.objectContaining({
        module: AuditModule.AUTH,
        action: AuditAction.LOGIN_SUCCEEDED,
        entityType: 'SESSION',
        entityId: 'session-123',
      }),
    );
  });

  it('rejects a valid password if a concurrent request locked the account', async () => {
    const lockedUntil = new Date(Date.now() + 15 * 60_000);
    loginAttemptsService.resetIfNotLocked.mockResolvedValue({
      allowed: false,
      lockedUntil,
    });

    await expectGenericLoginFailure(authService.login(loginDto));

    expect(passwordService.verify).toHaveBeenCalledWith(
      user.passwordHash,
      loginDto.password,
    );
    expect(loginAttemptsService.resetIfNotLocked).toHaveBeenCalledWith(
      user.id,
    );
    expect(usersService.updateLastLogin).not.toHaveBeenCalled();
    expect(sessionsService.createSession).not.toHaveBeenCalled();
    expect(jwtService.signAsync).not.toHaveBeenCalled();

    expect(audit.recordSafe).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.LOGIN_FAILED,
        description: 'Login failed: account temporarily locked',
        metadata: {
          reason: 'ACCOUNT_LOCKED',
          lockedUntil: lockedUntil.toISOString(),
        },
      }),
    );
  });

  it('does not include submitted passwords or password hashes in audit records', async () => {
    passwordService.verify.mockResolvedValue(false);

    await expectGenericLoginFailure(authService.login(loginDto));

    const auditPayload = JSON.stringify(audit.recordSafe.mock.calls);

    expect(auditPayload).not.toContain(loginDto.password);
    expect(auditPayload).not.toContain(user.passwordHash);
    expect(auditPayload).not.toContain('passwordHash');
  });
});
