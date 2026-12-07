import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

import type { AuditAction } from './enums/audit-action.enum.js';
import type { AuditModule } from './enums/audit-module.enum.js';
import type { AuditStatus } from './enums/audit-status.enum.js';

/**
 * System-wide audit trail. Replaces the former RBAC-only audit table
 * (rbacAuditLogs) and keeps all of its historical records.
 */
@Entity('auditLogs')
@Index('IDX_auditLogs_entity', ['entityType', 'entityId'])
@Index('IDX_auditLogs_actor', ['actorUserId'])
@Index('IDX_auditLogs_module_action', ['module', 'action'])
@Index('IDX_auditLogs_status', ['status'])
@Index('IDX_auditLogs_organization', ['organizationId'])
@Index('IDX_auditLogs_createdAt', ['createdAt'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // Which part of the system produced the record (AUTH, RBAC, MPDSR, ...).
  @Column({ type: 'varchar', length: 30 })
  module: AuditModule;

  @Column({ type: 'varchar', length: 50 })
  action: AuditAction;

  @Column({ type: 'varchar', length: 20 })
  status: AuditStatus;

  @Column({ type: 'varchar', length: 36, nullable: true })
  actorUserId: string | null;

  // Examples: ROLE, USER_ROLE_ASSIGNMENT, MPDSR_CASE, SESSION.
  @Column({ type: 'varchar', length: 50 })
  entityType: string;

  // Null for events with no target record, e.g. a failed login.
  @Column({ type: 'varchar', length: 36, nullable: true })
  entityId: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  organizationId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  requestId: string | null;

  @Column({ type: 'varchar', length: 45, nullable: true })
  ipAddress: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  userAgent: string | null;

  @Column({ type: 'json', nullable: true })
  beforeValues: Record<string, unknown> | null;

  @Column({ type: 'json', nullable: true })
  afterValues: Record<string, unknown> | null;

  @Column({ type: 'json', nullable: true })
  metadata: Record<string, unknown> | null;

  // Kept for compatibility with existing RBAC records and callers.
  @Column({ type: 'json', nullable: true })
  details: Record<string, unknown> | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;
}
