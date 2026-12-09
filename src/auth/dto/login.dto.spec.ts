import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';

import { LoginDto } from './login.dto.js';

describe('LoginDto', () => {
  const validPayload = {
    email: 'user@example.com',
    password: 'Valid-Password-123!',
  };

  it('accepts a valid email and password', async () => {
    const dto = plainToInstance(LoginDto, validPayload);

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects an invalid email address', async () => {
    const dto = plainToInstance(LoginDto, {
      ...validPayload,
      email: 'not-an-email',
    });

    const errors = await validate(dto);

    expect(errors.some((error) => error.property === 'email')).toBe(true);
  });

  it('rejects passwords shorter than eight characters', async () => {
    const dto = plainToInstance(LoginDto, {
      ...validPayload,
      password: 'Short7!',
    });

    const errors = await validate(dto);

    expect(errors.some((error) => error.property === 'password')).toBe(true);
  });

  it('rejects passwords longer than 128 characters', async () => {
    const dto = plainToInstance(LoginDto, {
      ...validPayload,
      password: 'A'.repeat(129),
    });

    const errors = await validate(dto);

    expect(errors.some((error) => error.property === 'password')).toBe(true);
  });

  it('accepts a password of exactly 128 characters', async () => {
    const dto = plainToInstance(LoginDto, {
      ...validPayload,
      password: 'A'.repeat(128),
    });

    const errors = await validate(dto);

    expect(errors.some((error) => error.property === 'password')).toBe(false);
  });
});
