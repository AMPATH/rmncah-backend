import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, type EntityManager, type Repository } from 'typeorm';

import { User } from '../../users/entities/user.entity.js';
import { RbacAuditLog } from './rbac-audit-log.entity.js';

export type RbacAuditAction =
  | 'ROLE_CREATED'
  | 'ROLE_UPDATED'
  | 'ROLE_ACTIVATED'
  | 'ROLE_DEACTIVATED'
  | 'PERMISSIONS_GRANTED'
  | 'PERMISSIONS_REVOKED'
  | 'PERMISSIONS_REPLACED'
  | 'ROLE_ASSIGNED'
  | 'ROLE_REVOKED'
  | 'USER_PERMISSION_GRANTED'
  | 'USER_PERMISSION_REVOKED';

export type RbacAuditLogWithActor = RbacAuditLog & {
  actor: {
    id: string;
    firstName: string;
    lastName: string;
  } | null;
};

export interface RbacAuditEntry {
  actorUserId: string | null;
  action: RbacAuditAction;
  entityType:
    | 'ROLE'
    | 'USER_ROLE_ASSIGNMENT'
    | 'USER_PERMISSION_ASSIGNMENT';
  entityId: string;
  details?: Record<string, unknown>;
}

@Injectable()
export class RbacAuditService {
  constructor(
    @InjectRepository(RbacAuditLog)
    private readonly auditRepository: Repository<RbacAuditLog>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  /** Records a change; inside a transaction when a manager is given. */
  async record(
    entry: RbacAuditEntry,
    manager?: EntityManager,
  ): Promise<void> {
    const repository = manager
      ? manager.getRepository(RbacAuditLog)
      : this.auditRepository;

    await repository.save(
      repository.create({
        actorUserId: entry.actorUserId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        details: entry.details ?? null,
      }),
    );
  }

  findForEntity(
    entityType: RbacAuditEntry['entityType'],
    entityId: string,
  ): Promise<RbacAuditLog[]> {
    return this.auditRepository.find({
      where: { entityType, entityId },
      order: { createdAt: 'DESC' },
    });
  }

  /** The latest changes first, each with the name of the person who made it. */
  async findRecent(limit = 50): Promise<RbacAuditLogWithActor[]> {
    const logs = await this.auditRepository.find({
      order: { createdAt: 'DESC' },
      take: Math.min(Math.max(limit, 1), 200),
    });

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
      const actor = log.actorUserId
        ? byId.get(log.actorUserId)
        : undefined;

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
