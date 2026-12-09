import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { AccountStatus } from '../shared/users/enum/users.enum.js';
import { InvitationsService } from '../shared/invitations/invitations.service.js';
import { AcceptInvitationDto } from './dto/accept-invitation.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { PasswordService } from './password.service.js';
import { LoginAttemptsService } from './login-attempts/login-attempts.service.js';
import { LoginDto } from './dto/login.dto.js';
import { SessionsService } from './sessions/sessions.service.js';
import { UsersService } from '../shared/users/users.service.js';
import { AuditService } from '../shared/audit/audit.service.js';
import { AuditAction } from '../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../shared/audit/enums/audit-module.enum.js';
import { AuditStatus } from '../shared/audit/enums/audit-status.enum.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly passwordService: PasswordService,
    private readonly jwtService: JwtService,
    private readonly sessionsService: SessionsService,
    private readonly invitationsService: InvitationsService,
    private readonly audit: AuditService,
    private readonly loginAttemptsService: LoginAttemptsService,
  ) {}

  // Activates a pending account using a valid invitation and a new password.
  async acceptInvitation(
    acceptInvitationDto: AcceptInvitationDto,
  ): Promise<{ message: string }> {
    const passwordHash = await this.passwordService.hash(
      acceptInvitationDto.password,
    );

    await this.invitationsService.acceptInvitation(
      acceptInvitationDto.token,
      passwordHash,
    );

    return {
      message: 'Account activated successfully. You can now log in.',
    };
  }

  // Changes the authenticated user's password and revokes all active sessions.
  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<{ message: string }> {
    const user = await this.usersService.findByIdWithPassword(userId);

    if (!user || !user.passwordHash || user.status !== AccountStatus.ACTIVE) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const currentPasswordIsValid = await this.passwordService.verify(
      user.passwordHash,
      dto.currentPassword,
    );

    if (!currentPasswordIsValid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const newPasswordIsSame = await this.passwordService.verify(
      user.passwordHash,
      dto.newPassword,
    );

    if (newPasswordIsSame) {
      throw new BadRequestException(
        'New password must be different from the current password',
      );
    }

    const newPasswordHash = await this.passwordService.hash(dto.newPassword);

    const passwordUpdated = await this.usersService.updatePasswordIfUnchanged(
      user.id,
      user.passwordHash,
      newPasswordHash,
    );

    if (!passwordUpdated) {
      throw new UnauthorizedException(
        'Password could not be changed. Please log in again.',
      );
    }

    // All existing sessions, including the current one, must authenticate again.
    await this.sessionsService.revokeAllSessions(user.id);

    await this.audit.recordSafe({
      module: AuditModule.AUTH,
      action: AuditAction.PASSWORD_CHANGED,
      actorUserId: userId,
      entityType: 'USER',
      entityId: userId,
      description: 'User changed their password',
    });

    return {
      message: 'Password changed successfully. Please log in again.',
    };
  }

  // Authenticates a user and creates a login session.
  async login(
    loginDto: LoginDto,
    ipAddress: string | null = null,
    userAgent: string | null = null,
  ) {
    const user = await this.usersService.findByEmailWithPassword(
      loginDto.email,
    );

    // Keep the response generic and perform comparable password work for
    // unknown, inactive, and passwordless accounts.
    if (!user || !user.passwordHash || user.status !== AccountStatus.ACTIVE) {
      if (user?.passwordHash) {
        await this.passwordService.verify(user.passwordHash, loginDto.password);
      } else {
        await this.passwordService.hash(loginDto.password);
      }

      await this.audit.recordSafe({
        module: AuditModule.AUTH,
        action: AuditAction.LOGIN_FAILED,
        status: AuditStatus.FAILURE,
        actorUserId: user?.id ?? null,
        entityType: 'USER',
        entityId: user?.id ?? null,
        description: 'Login failed: account unavailable',
        metadata: {
          reason: !user
            ? 'ACCOUNT_NOT_FOUND'
            : !user.passwordHash
              ? 'NO_PASSWORD_SET'
              : 'ACCOUNT_NOT_ACTIVE',
        },
      });

      throw new UnauthorizedException('Invalid email or password');
    }

    if (this.loginAttemptsService.isLocked(user)) {
      await this.audit.recordSafe({
        module: AuditModule.AUTH,
        action: AuditAction.LOGIN_FAILED,
        status: AuditStatus.FAILURE,
        actorUserId: user.id,
        entityType: 'USER',
        entityId: user.id,
        description: 'Login failed: account temporarily locked',
        metadata: {
          reason: 'ACCOUNT_LOCKED',
          lockedUntil: user.lockedUntil?.toISOString() ?? null,
        },
      });

      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordIsValid = await this.passwordService.verify(
      user.passwordHash,
      loginDto.password,
    );

    if (!passwordIsValid) {
      const outcome = await this.loginAttemptsService.registerFailure(user.id);

      await this.audit.recordSafe({
        module: AuditModule.AUTH,
        action: AuditAction.LOGIN_FAILED,
        status: AuditStatus.FAILURE,
        actorUserId: user.id,
        entityType: 'USER',
        entityId: user.id,
        description: outcome.lockedNow
          ? 'Login failed: account locked after repeated failures'
          : 'Login failed: invalid password',
        metadata: {
          reason: outcome.lockedNow ? 'ACCOUNT_LOCKED' : 'INVALID_PASSWORD',
          attempts: outcome.attempts,
          lockedUntil: outcome.lockedUntil?.toISOString() ?? null,
        },
      });

      throw new UnauthorizedException('Invalid email or password');
    }

    const loginAllowance =
      await this.loginAttemptsService.resetIfNotLocked(user.id);

    if (!loginAllowance.allowed) {
      await this.audit.recordSafe({
        module: AuditModule.AUTH,
        action: AuditAction.LOGIN_FAILED,
        status: AuditStatus.FAILURE,
        actorUserId: user.id,
        entityType: 'USER',
        entityId: user.id,
        description: 'Login failed: account temporarily locked',
        metadata: {
          reason: 'ACCOUNT_LOCKED',
          lockedUntil: loginAllowance.lockedUntil?.toISOString() ?? null,
        },
      });

      throw new UnauthorizedException('Invalid email or password');
    }

    await this.usersService.updateLastLogin(user.id);

    const { session, refreshToken } = await this.sessionsService.createSession(
      user.id,
      ipAddress,
      userAgent,
    );

    await this.audit.recordSafe({
      module: AuditModule.AUTH,
      action: AuditAction.LOGIN_SUCCEEDED,
      actorUserId: user.id,
      entityType: 'SESSION',
      entityId: session.id,
      description: 'User logged in',
    });

    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      sid: session.id,
    });

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: 900,
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        status: user.status,
        mustChangePassword: user.mustChangePassword,
      },
    };
  }

  // Rotates the refresh token and issues a new access token.
  async refresh(currentRefreshToken: string) {
    const { session, refreshToken } =
      await this.sessionsService.rotateRefreshToken(currentRefreshToken);

    const user = await this.usersService.findOne(session.userId);

    if (user.status !== AccountStatus.ACTIVE) {
      await this.sessionsService.revokeSession(session.id, user.id);
      throw new UnauthorizedException('Account is not active');
    }

    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      sid: session.id,
    });

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: 900,
    };
  }

  // Retrieves all login sessions belonging to a user.
  async getSessions(userId: string) {
    return this.sessionsService.findUserSessions(userId);
  }

  // Revokes a specific login session belonging to a user.
  async revokeSession(userId: string, sessionId: string): Promise<void> {
    await this.sessionsService.revokeSession(sessionId, userId);

    await this.audit.recordSafe({
      module: AuditModule.AUTH,
      action: AuditAction.LOGOUT,
      actorUserId: userId,
      entityType: 'SESSION',
      entityId: sessionId,
      description: 'Session revoked by user',
    });
  }

  // Revokes the current login session.
  async logout(userId: string, sessionId: string): Promise<void> {
    await this.sessionsService.revokeSession(sessionId, userId);

    await this.audit.recordSafe({
      module: AuditModule.AUTH,
      action: AuditAction.LOGOUT,
      actorUserId: userId,
      entityType: 'SESSION',
      entityId: sessionId,
      description: 'User logged out',
    });
  }

  // Revokes all login sessions belonging to a user.
  async logoutAll(userId: string): Promise<void> {
    await this.sessionsService.revokeAllSessions(userId);

    await this.audit.recordSafe({
      module: AuditModule.AUTH,
      action: AuditAction.LOGOUT,
      actorUserId: userId,
      entityType: 'USER',
      entityId: userId,
      description: 'User logged out of all sessions',
      metadata: { scope: 'ALL_SESSIONS' },
    });
  }
}
