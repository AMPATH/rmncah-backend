import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';

export interface AuditRequestContext {
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}

const storage = new AsyncLocalStorage<{ request: Request }>();

/** Express middleware: makes the current request available to AuditService. */
export function auditContextMiddleware(
  request: Request,
  _response: Response,
  next: NextFunction,
): void {
  storage.run({ request }, next);
}

/** Values are read lazily so the request-id middleware can run later. */
export function getAuditContext(): AuditRequestContext | null {
  const store = storage.getStore();

  if (!store) return null;

  const { request } = store;
  const requestId = request.headers['x-request-id'];
  const userAgent = request.headers['user-agent'];

  return {
    requestId: Array.isArray(requestId) ? (requestId[0] ?? null) : (requestId ?? null),
    ipAddress: request.ip ?? null,
    userAgent: Array.isArray(userAgent) ? (userAgent[0] ?? null) : (userAgent ?? null),
  };
}
