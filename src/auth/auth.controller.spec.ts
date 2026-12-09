import { describe, expect, it, vi } from 'vitest';
import type { Request } from 'express';

import { AuthController } from './auth.controller.js';
import type { LoginDto } from './dto/login.dto.js';

describe('AuthController login request metadata', () => {
  const loginDto = {
    email: 'test@example.com',
    password: 'Correct-Password-123!',
  } as LoginDto;

  function createController() {
    const authService = {
      login: vi.fn().mockResolvedValue({ accessToken: 'access-token' }),
    };

    const controller = new AuthController(
      authService as never,
      {} as never,
      {} as never,
    );

    return { controller, authService };
  }

  it('forwards client IP and User-Agent to AuthService', async () => {
    const { controller, authService } = createController();
    const request = {
      ip: '203.0.113.25',
      socket: { remoteAddress: '10.0.0.2' },
      get: vi.fn().mockReturnValue('Test Browser/1.0'),
    } as unknown as Request;

    await controller.login(loginDto, request);

    expect(authService.login).toHaveBeenCalledWith(
      loginDto,
      '203.0.113.25',
      'Test Browser/1.0',
    );
    expect(request.get).toHaveBeenCalledWith('user-agent');
  });

  it('falls back to the socket address when Express has no client IP', async () => {
    const { controller, authService } = createController();
    const request = {
      ip: undefined,
      socket: { remoteAddress: '192.0.2.44' },
      get: vi.fn().mockReturnValue(undefined),
    } as unknown as Request;

    await controller.login(loginDto, request);

    expect(authService.login).toHaveBeenCalledWith(
      loginDto,
      '192.0.2.44',
      null,
    );
  });

  it('limits User-Agent metadata to 500 characters', async () => {
    const { controller, authService } = createController();
    const request = {
      ip: '203.0.113.25',
      socket: { remoteAddress: '10.0.0.2' },
      get: vi.fn().mockReturnValue('A'.repeat(700)),
    } as unknown as Request;

    await controller.login(loginDto, request);

    expect(authService.login).toHaveBeenCalledWith(
      loginDto,
      '203.0.113.25',
      'A'.repeat(500),
    );
  });
});
