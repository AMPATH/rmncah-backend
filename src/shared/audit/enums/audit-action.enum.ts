/**
 * Every action that can be written to the audit log.
 * The column is varchar(50), so keep values short and UPPER_SNAKE_CASE.
 */
export const AuditAction = {
  // RBAC (existing values, preserved exactly for historical records)
  ROLE_CREATED: 'ROLE_CREATED',
  ROLE_UPDATED: 'ROLE_UPDATED',
  ROLE_ACTIVATED: 'ROLE_ACTIVATED',
  ROLE_DEACTIVATED: 'ROLE_DEACTIVATED',
  PERMISSIONS_GRANTED: 'PERMISSIONS_GRANTED',
  PERMISSIONS_REVOKED: 'PERMISSIONS_REVOKED',
  PERMISSIONS_REPLACED: 'PERMISSIONS_REPLACED',
  ROLE_ASSIGNED: 'ROLE_ASSIGNED',
  ROLE_REVOKED: 'ROLE_REVOKED',
  USER_PERMISSION_GRANTED: 'USER_PERMISSION_GRANTED',
  USER_PERMISSION_REVOKED: 'USER_PERMISSION_REVOKED',

  // Authentication
  LOGIN_SUCCEEDED: 'LOGIN_SUCCEEDED',
  LOGIN_FAILED: 'LOGIN_FAILED',
  LOGOUT: 'LOGOUT',
  PASSWORD_CHANGED: 'PASSWORD_CHANGED',
  PASSWORD_RESET_REQUESTED: 'PASSWORD_RESET_REQUESTED',

  // Generic record lifecycle (module + entityType say what was affected)
  CREATED: 'CREATED',
  UPDATED: 'UPDATED',
  DELETED: 'DELETED',
  DEACTIVATED: 'DEACTIVATED',
  RESTORED: 'RESTORED',

  // Workflow
  SUBMITTED: 'SUBMITTED',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  ESCALATED: 'ESCALATED',
  EXPORTED: 'EXPORTED',
} as const;

export type AuditAction = (typeof AuditAction)[keyof typeof AuditAction];

export const AUDIT_ACTIONS: readonly AuditAction[] = Object.values(AuditAction);
