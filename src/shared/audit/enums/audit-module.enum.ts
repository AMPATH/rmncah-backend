/** The part of the system that produced an audit record. */
export const AuditModule = {
  AUTH: 'AUTH',
  RBAC: 'RBAC',
  USERS: 'USERS',
  MPDSR: 'MPDSR',
  EMONC: 'EMONC',
  REPORTING: 'REPORTING',
  PLATFORM: 'PLATFORM',
  INVITATIONS: 'INVITATIONS',
} as const;

export type AuditModule = (typeof AuditModule)[keyof typeof AuditModule];

export const AUDIT_MODULES: readonly AuditModule[] = Object.values(AuditModule);
