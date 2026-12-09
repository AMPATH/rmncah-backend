import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';

import { AuthController } from '../../src/auth/auth.controller.js';
import { AuthService } from '../../src/auth/auth.service.js';
import { PasswordResetsService } from '../../src/auth/password-resets/password-resets.service.js';
import { MyAccessService } from '../../src/auth/access/my-access.service.js';
import {
  createAuthThrottlerOptions,
  type LoginThrottlerOverrides,
} from '../../src/auth/login-throttler.config.js';

describe('Authentication throttling (HTTP)', () => {
  let app: NestExpressApplication | undefined;

  async function createTestApp(options: LoginThrottlerOverrides) {
    const moduleFixture = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot(
          createAuthThrottlerOptions({
            ...options,
            ttl: 60_000,
          }),
        ),
      ],
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: {
            login: vi.fn().mockRejectedValue(
              new UnauthorizedException('Invalid email or password'),
            ),
            acceptInvitation: vi.fn().mockRejectedValue(
              new UnauthorizedException(),
            ),
            refresh: vi.fn().mockRejectedValue(
              new UnauthorizedException(),
            ),
          },
        },
        {
          provide: PasswordResetsService,
          useValue: {
            requestPasswordReset: vi.fn().mockRejectedValue(
              new UnauthorizedException(),
            ),
            resetPassword: vi.fn().mockRejectedValue(
              new UnauthorizedException(),
            ),
          },
        },
        {
          provide: MyAccessService,
          useValue: {},
        },
      ],
    }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();

    app.setGlobalPrefix('api');
    app.set('trust proxy', 1);

    await app.init();
    return app;
  }

  async function postAuth(
    endpoint: string,
    body: Record<string, string>,
    ip: string,
  ) {
    if (!app) {
      throw new Error('Test application has not been initialized');
    }

    return request(app.getHttpServer())
      .post(`/api/auth/${endpoint}`)
      .set('X-Forwarded-For', ip)
      .set('User-Agent', 'Auth-Throttling-Test')
      .send(body);
  }

  async function login(email: string, ip: string) {
    return postAuth(
      'login',
      {
        email,
        password: 'Correct-Password-123!',
      },
      ip,
    );
  }

  beforeEach(() => {
    app = undefined;
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('limits login requests by IP across different email addresses', async () => {
    await createTestApp({ ipLimit: 3, emailLimit: 10 });

    expect((await login('one@example.com', '198.51.100.10')).status).toBe(401);
    expect((await login('two@example.com', '198.51.100.10')).status).toBe(401);
    expect((await login('three@example.com', '198.51.100.10')).status).toBe(401);

    expect((await login('four@example.com', '198.51.100.10')).status).toBe(429);
  });

  it('limits login requests by email across different IP addresses', async () => {
    await createTestApp({ ipLimit: 10, emailLimit: 2 });

    expect((await login('same@example.com', '198.51.100.11')).status).toBe(401);
    expect((await login('same@example.com', '198.51.100.12')).status).toBe(401);

    expect((await login('same@example.com', '198.51.100.13')).status).toBe(429);
  });

  it('normalizes email addresses before applying the login email limit', async () => {
    await createTestApp({ ipLimit: 10, emailLimit: 2 });

    expect((await login('same@example.com', '198.51.100.21')).status).toBe(401);
    expect((await login('SAME@example.com', '198.51.100.22')).status).toBe(401);

    expect((await login(' Same@Example.com ', '198.51.100.23')).status).toBe(429);
  });

  it('does not combine counters for unrelated login IP and email pairs', async () => {
    await createTestApp({ ipLimit: 2, emailLimit: 2 });

    expect((await login('first@example.com', '198.51.100.31')).status).toBe(401);
    expect((await login('second@example.com', '198.51.100.32')).status).toBe(401);
    expect((await login('third@example.com', '198.51.100.33')).status).toBe(401);
  });

  it('limits invitation acceptance by IP', async () => {
    await createTestApp({ invitationIpLimit: 2 });

    const body = {
      token: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      password: 'Example-Password-123!',
    };

    expect((await postAuth('accept-invitation', body, '198.51.100.41')).status).toBe(401);
    expect((await postAuth('accept-invitation', body, '198.51.100.41')).status).toBe(401);
    expect((await postAuth('accept-invitation', body, '198.51.100.41')).status).toBe(429);
  });

  it('limits password-reset requests by IP', async () => {
    await createTestApp({ forgotIpLimit: 2, forgotEmailLimit: 10 });

    expect(
      (await postAuth(
        'forgot-password',
        { email: 'one@example.com' },
        '198.51.100.42',
      )).status,
    ).toBe(401);

    expect(
      (await postAuth(
        'forgot-password',
        { email: 'two@example.com' },
        '198.51.100.42',
      )).status,
    ).toBe(401);

    expect(
      (await postAuth(
        'forgot-password',
        { email: 'three@example.com' },
        '198.51.100.42',
      )).status,
    ).toBe(429);
  });

  it('limits password-reset requests by normalized email across IPs', async () => {
    await createTestApp({ forgotIpLimit: 10, forgotEmailLimit: 2 });

    expect(
      (await postAuth(
        'forgot-password',
        { email: 'same@example.com' },
        '198.51.100.43',
      )).status,
    ).toBe(401);

    expect(
      (await postAuth(
        'forgot-password',
        { email: 'SAME@example.com' },
        '198.51.100.44',
      )).status,
    ).toBe(401);

    expect(
      (await postAuth(
        'forgot-password',
        { email: ' Same@Example.com ' },
        '198.51.100.45',
      )).status,
    ).toBe(429);
  });

  it('limits password-reset completion by IP', async () => {
    await createTestApp({ resetIpLimit: 2 });

    const body = {
      token: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      password: 'Example-Password-123!',
    };

    expect((await postAuth('reset-password', body, '198.51.100.46')).status).toBe(401);
    expect((await postAuth('reset-password', body, '198.51.100.46')).status).toBe(401);
    expect((await postAuth('reset-password', body, '198.51.100.46')).status).toBe(429);
  });

  it('limits refresh-token requests by IP', async () => {
    await createTestApp({ refreshIpLimit: 2 });

    const body = { refreshToken: 'a'.repeat(86) };

    expect((await postAuth('refresh', body, '198.51.100.47')).status).toBe(401);
    expect((await postAuth('refresh', body, '198.51.100.47')).status).toBe(401);
    expect((await postAuth('refresh', body, '198.51.100.47')).status).toBe(429);
  });
});
