export const AuditStatus = {
  SUCCESS: 'SUCCESS',
  FAILURE: 'FAILURE',
} as const;

export type AuditStatus = (typeof AuditStatus)[keyof typeof AuditStatus];

export const AUDIT_STATUSES: readonly AuditStatus[] = Object.values(AuditStatus);
