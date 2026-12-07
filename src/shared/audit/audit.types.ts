import type { AuditLog } from './audit-log.entity.js';
import type { AuditAction } from './enums/audit-action.enum.js';
import type { AuditModule } from './enums/audit-module.enum.js';
import type { AuditStatus } from './enums/audit-status.enum.js';

/** What a caller passes to AuditService.record(). */
export interface AuditEntry {
  module: AuditModule;
  action: AuditAction;
  entityType: string;
  entityId?: string | null;
  actorUserId?: string | null;
  status?: AuditStatus; // defaults to SUCCESS
  description?: string | null;
  organizationId?: string | null;
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  beforeValues?: Record<string, unknown> | null;
  afterValues?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  details?: Record<string, unknown> | null;
}

export type AuditLogWithActor = AuditLog & {
  actor: {
    id: string;
    firstName: string;
    lastName: string;
  } | null;
};

export interface PaginatedAuditLogs {
  items: AuditLogWithActor[];
  total: number;
  page: number;
  limit: number;
}
