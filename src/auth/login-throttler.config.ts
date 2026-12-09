import { createHash } from 'node:crypto';
import type { ThrottlerGetTrackerFunction } from '@nestjs/throttler';

const getLoginIpTracker: ThrottlerGetTrackerFunction = (request) => {
  const ip = typeof request.ip === 'string' ? request.ip : '';
  const socket = request.socket as { remoteAddress?: string } | undefined;
  return ip || socket?.remoteAddress || 'unknown';
};

const getLoginEmailTracker: ThrottlerGetTrackerFunction = (request) => {
  const body = request.body as { email?: unknown } | undefined;
  const email =
    typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';

  return createHash('sha256').update(email).digest('hex');
};

export interface LoginThrottlerOverrides {
  ipLimit?: number;
  emailLimit?: number;
  invitationIpLimit?: number;
  forgotIpLimit?: number;
  forgotEmailLimit?: number;
  resetIpLimit?: number;
  refreshIpLimit?: number;
  ttl?: number;
}

export function createLoginThrottlerOptions(
  overrides: LoginThrottlerOverrides = {},
) {
  const ttl = overrides.ttl ?? 15 * 60 * 1000;

  return [
    {
      name: 'login-ip',
      limit: overrides.ipLimit ?? 10,
      ttl,
      getTracker: getLoginIpTracker,
    },
    {
      name: 'login-email',
      limit: overrides.emailLimit ?? 5,
      ttl,
      getTracker: getLoginEmailTracker,
    },
  ];
}

export function createAuthThrottlerOptions(
  overrides: LoginThrottlerOverrides = {},
) {
  const ttl = overrides.ttl ?? 15 * 60 * 1000;

  return [
    ...createLoginThrottlerOptions(overrides),
    {
      name: 'invitation-ip',
      limit: overrides.invitationIpLimit ?? 5,
      ttl,
      getTracker: getLoginIpTracker,
    },
    {
      name: 'forgot-ip',
      limit: overrides.forgotIpLimit ?? 5,
      ttl,
      getTracker: getLoginIpTracker,
    },
    {
      name: 'forgot-email',
      limit: overrides.forgotEmailLimit ?? 3,
      ttl,
      getTracker: getLoginEmailTracker,
    },
    {
      name: 'reset-ip',
      limit: overrides.resetIpLimit ?? 5,
      ttl,
      getTracker: getLoginIpTracker,
    },
    {
      name: 'refresh-ip',
      limit: overrides.refreshIpLimit ?? 60,
      ttl,
      getTracker: getLoginIpTracker,
    },
  ];
}
