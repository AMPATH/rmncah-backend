import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  In,
  LessThanOrEqual,
  MoreThanOrEqual,
  type EntityManager,
  type FindOptionsWhere,
  type Repository,
} from 'typeorm';

import { User } from '../users/entities/user.entity.js';
import { AuditLog } from './audit-log.entity.js';
import { getAuditContext } from './audit-context.js';
import { AUDIT_DEFAULT_LIMIT, AUDIT_MAX_LIMIT } from './audit.constants.js';
import type {
  AuditEntry,
  AuditLogWithActor,
  PaginatedAuditLogs,
} from './audit.types.js';
import type { AuditQueryDto } from './dto/audit-query.dto.js';
import { AuditStatus } from './enums/audit-status.enum.js';

function truncate(
  value: string | null | undefined,
  max: number,
): string | null {
  if (value === null || value === undefined) return null;

  return value.length > max ? value.slice(0, max) : value;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditLog)
    private readonly auditRepository: Repository<AuditLog>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  /**
   * Records an event; inside the caller's transaction when a manager is
   * given, so the audit row commits or rolls back with the change itself.
   */
  async record(entry: AuditEntry, manager?: EntityManager): Promise<void> {
    const repository = manager
      ? manager.getRepository(AuditLog)
      : this.auditRepository;

    const context = getAuditContext();

    await repository.save(
      repository.create({
        module: entry.module,
        action: entry.action,
        status: entry.status ?? AuditStatus.SUCCESS,
        actorUserId: entry.actorUserId ?? null,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        description: truncate(entry.description, 255),
        organizationId: entry.organizationId ?? null,
        requestId: truncate(entry.requestId ?? context?.requestId, 64),
        ipAddress: truncate(entry.ipAddress ?? context?.ipAddress, 45),
        userAgent: truncate(entry.userAgent ?? context?.userAgent, 512),
        beforeValues: entry.beforeValues ?? null,
        afterValues: entry.afterValues ?? null,
        metadata: entry.metadata ?? null,
        details: entry.details ?? null,
      }),
    );
  }

  /**
   * For events outside a transaction (e.g. a failed login): an audit write
   * problem is logged but never fails the user's request.
   */
  async recordSafe(entry: AuditEntry): Promise<void> {
    try {
      await this.record(entry);
    } catch (error) {
      this.logger.error(
        'Failed to write audit record ' + entry.module + '/' + entry.action,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  findForEntity(
    entityType: string,
    entityId: string,
  ): Promise<AuditLog[]> {
    return this.auditRepository.find({
      where: { entityType, entityId },
      order: { createdAt: 'DESC' },
    });
  }

  /** The latest records first, each with the name of the actor. */
  async findRecent(limit = AUDIT_DEFAULT_LIMIT): Promise<AuditLogWithActor[]> {
    const logs = await this.auditRepository.find({
      order: { createdAt: 'DESC' },
      take: Math.min(Math.max(limit, 1), AUDIT_MAX_LIMIT),
    });

    return this.withActors(logs);
  }

  /** Filtered, paginated search across all modules. */
  async query(filters: AuditQueryDto): Promise<PaginatedAuditLogs> {
    const where: FindOptionsWhere<AuditLog> = {};

    if (filters.module) where.module = filters.module;
    if (filters.action) where.action = filters.action;
    if (filters.status) where.status = filters.status;
    if (filters.actorUserId) where.actorUserId = filters.actorUserId;
    if (filters.entityType) where.entityType = filters.entityType;
    if (filters.entityId) where.entityId = filters.entityId;
    if (filters.organizationId) where.organizationId = filters.organizationId;

    if (filters.from && filters.to) {
      where.createdAt = Between(filters.from, filters.to);
    } else if (filters.from) {
      where.createdAt = MoreThanOrEqual(filters.from);
    } else if (filters.to) {
      where.createdAt = LessThanOrEqual(filters.to);
    }

    const [logs, total] = await this.auditRepository.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit,
    });

    return {
      items: await this.withActors(logs),
      total,
      page: filters.page,
      limit: filters.limit,
    };
  }

  private async withActors(logs: AuditLog[]): Promise<AuditLogWithActor[]> {
    const actorIds = [
      ...new Set(
        logs.flatMap((log) => (log.actorUserId ? [log.actorUserId] : [])),
      ),
    ];

    const actors = actorIds.length
      ? await this.userRepository.find({
          where: { id: In(actorIds) },
          select: { id: true, firstName: true, lastName: true },
          withDeleted: true,
        })
      : [];

    const byId = new Map(actors.map((actor) => [actor.id, actor]));

    return logs.map((log) => {
      const actor = log.actorUserId ? byId.get(log.actorUserId) : undefined;

      return {
        ...log,
        actor: actor
          ? {
              id: actor.id,
              firstName: actor.firstName,
              lastName: actor.lastName,
            }
          : null,
      };
    });
  }
}
