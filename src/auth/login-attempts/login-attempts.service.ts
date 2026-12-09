import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';

import { User } from '../../shared/users/entities/user.entity.js';

const MINUTE_MS = 60_000;

export interface LoginFailureOutcome {
  attempts: number;
  lockedNow: boolean;
  lockedUntil: Date | null;
}

@Injectable()
export class LoginAttemptsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
  ) {}

  private setting(name: string, fallback: number): number {
    const value = Number(this.configService.get(name, fallback));
    return Number.isFinite(value) && value > 0 ? value : fallback;
  }

  isLocked(user: Pick<User, 'lockedUntil'>, now: Date = new Date()): boolean {
    return !!user.lockedUntil && user.lockedUntil > now;
  }

  async registerFailure(userId: string): Promise<LoginFailureOutcome> {
    const maxAttempts = this.setting('LOGIN_MAX_FAILED_ATTEMPTS', 5);
    const windowMs =
      this.setting('LOGIN_ATTEMPT_WINDOW_MINUTES', 15) * MINUTE_MS;
    const lockoutMs = this.setting('LOGIN_LOCKOUT_MINUTES', 15) * MINUTE_MS;

    return this.dataSource.transaction(async (manager) => {
      const usersRepository = manager.getRepository(User);

      const user = await usersRepository.findOne({
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!user) {
        return { attempts: 0, lockedNow: false, lockedUntil: null };
      }

      const now = new Date();
      const windowStart = new Date(now.getTime() - windowMs);

      // An expired lockout begins a fresh attempt counter.
      const lockoutExpired = !!user.lockedUntil && user.lockedUntil <= now;

      const previousAttempts =
        !lockoutExpired &&
        user.lastFailedLoginAt &&
        user.lastFailedLoginAt > windowStart
          ? user.failedLoginAttempts
          : 0;

      const attempts = previousAttempts + 1;
      const lockedNow = attempts >= maxAttempts;

      // Clear expired lockout timestamps instead of retaining stale values.
      const lockedUntil = lockedNow
        ? new Date(now.getTime() + lockoutMs)
        : lockoutExpired
          ? null
          : user.lockedUntil;

      await usersRepository.update(
        { id: userId },
        {
          failedLoginAttempts: attempts,
          lastFailedLoginAt: now,
          lockedUntil,
        },
      );

      return { attempts, lockedNow, lockedUntil };
    });
  }

  // Atomically checks the lockout state and clears failed attempts before
  // allowing a successful login to proceed.
  async resetIfNotLocked(
    userId: string,
  ): Promise<{ allowed: boolean; lockedUntil: Date | null }> {
    return this.dataSource.transaction(async (manager) => {
      const usersRepository = manager.getRepository(User);

      const user = await usersRepository.findOne({
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!user) {
        return { allowed: false, lockedUntil: null };
      }

      const now = new Date();

      if (this.isLocked(user, now)) {
        return { allowed: false, lockedUntil: user.lockedUntil };
      }

      await usersRepository.update(
        { id: userId },
        {
          failedLoginAttempts: 0,
          lastFailedLoginAt: null,
          lockedUntil: null,
        },
      );

      return { allowed: true, lockedUntil: null };
    });
  }
}
