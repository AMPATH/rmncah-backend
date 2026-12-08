import { BadRequestException } from '@nestjs/common';

import { AUDIT_DEFAULT_LIMIT, AUDIT_MAX_LIMIT } from '../audit.constants.js';
import { AUDIT_ACTIONS, type AuditAction } from '../enums/audit-action.enum.js';
import { AUDIT_MODULES, type AuditModule } from '../enums/audit-module.enum.js';
import { AUDIT_STATUSES, type AuditStatus } from '../enums/audit-status.enum.js';

export interface AuditQueryDto {
  module?: AuditModule;
  action?: AuditAction;
  status?: AuditStatus;
  actorUserId?: string;
  entityType?: string;
  entityId?: string;
  organizationId?: string;
  from?: Date;
  to?: Date;
  page: number;
  limit: number;
}

type RawQuery = Record<string, string | string[] | undefined>;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTITY_TYPE_PATTERN = /^[A-Z][A-Z0-9_]{0,49}$/;

function single(raw: RawQuery, key: string): string | undefined {
  const value = raw[key];

  if (Array.isArray(value)) {
    throw new BadRequestException('"' + key + '" must be provided once.');
  }

  return value === undefined || value === '' ? undefined : value;
}

function oneOf<T extends string>(
  raw: RawQuery,
  key: string,
  allowed: readonly T[],
): T | undefined {
  const value = single(raw, key);

  if (value === undefined) return undefined;

  if (!(allowed as readonly string[]).includes(value)) {
    throw new BadRequestException(
      '"' + key + '" must be one of: ' + allowed.join(', ') + '.',
    );
  }

  return value as T;
}

function uuid(raw: RawQuery, key: string): string | undefined {
  const value = single(raw, key);

  if (value === undefined) return undefined;

  if (!UUID_PATTERN.test(value)) {
    throw new BadRequestException('"' + key + '" must be a UUID.');
  }

  return value;
}

function date(raw: RawQuery, key: string): Date | undefined {
  const value = single(raw, key);

  if (value === undefined) return undefined;

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(
      '"' + key + '" must be a valid ISO 8601 date.',
    );
  }

  return parsed;
}

function positiveInt(
  raw: RawQuery,
  key: string,
  fallback: number,
  max?: number,
): number {
  const value = single(raw, key);

  if (value === undefined) return fallback;

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new BadRequestException('"' + key + '" must be a positive integer.');
  }

  return max ? Math.min(parsed, max) : parsed;
}

/** Validates and normalises the query string of GET /audit. */
export function parseAuditQuery(raw: RawQuery): AuditQueryDto {
  const entityType = single(raw, 'entityType');

  if (entityType !== undefined && !ENTITY_TYPE_PATTERN.test(entityType)) {
    throw new BadRequestException(
      '"entityType" must be UPPER_SNAKE_CASE, up to 50 characters.',
    );
  }

  const from = date(raw, 'from');
  const to = date(raw, 'to');

  if (from && to && from > to) {
    throw new BadRequestException('"from" must not be after "to".');
  }

  return {
    module: oneOf(raw, 'module', AUDIT_MODULES),
    action: oneOf(raw, 'action', AUDIT_ACTIONS),
    status: oneOf(raw, 'status', AUDIT_STATUSES),
    actorUserId: uuid(raw, 'actorUserId'),
    entityType,
    entityId: uuid(raw, 'entityId'),
    organizationId: uuid(raw, 'organizationId'),
    from,
    to,
    page: positiveInt(raw, 'page', 1),
    limit: positiveInt(raw, 'limit', AUDIT_DEFAULT_LIMIT, AUDIT_MAX_LIMIT),
  };
}
