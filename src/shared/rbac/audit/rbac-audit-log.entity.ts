import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Records changes to roles, permissions and role assignments.
 */
@Entity('rbacAuditLogs')
@Index('IDX_rbacAuditLogs_entity', ['entityType', 'entityId'])
@Index('IDX_rbacAuditLogs_actor', ['actorUserId'])
export class RbacAuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  actorUserId: string | null;

  // Examples: ROLE_CREATED, ROLE_UPDATED, PERMISSIONS_REPLACED.
  @Column({ type: 'varchar', length: 50 })
  action: string;

  // Examples: ROLE, USER_ROLE_ASSIGNMENT.
  @Column({ type: 'varchar', length: 50 })
  entityType: string;

  @Column({ type: 'varchar', length: 36 })
  entityId: string;

  @Column({ type: 'json', nullable: true })
  details: Record<string, unknown> | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;
}
