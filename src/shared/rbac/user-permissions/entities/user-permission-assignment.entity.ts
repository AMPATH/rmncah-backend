import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import type { Relation } from 'typeorm';

import { User } from '../../../users/entities/user.entity.js';
import { UserOrganizationAssignment } from '../../../user-organization-assignments/entities/user-organization-assignment.entity.js';
import { Permission } from '../../permissions/entities/permission.entity.js';
import { PermissionEffect } from '../../enum/permission-effect.enum.js';

@Entity('userPermissionAssignments')
@Index([
  'userId',
  'permissionId',
  'organizationAssignmentId',
  'revokedAt',
  'expiresAt',
])
@Index(['userId', 'grantedAt'])
export class UserPermissionAssignment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: Relation<User>;

  @Column({ type: 'varchar', length: 36 })
  permissionId: string;

  @ManyToOne(() => Permission, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'permissionId' })
  permission: Relation<Permission>;

  @Column({ type: 'varchar', length: 36, nullable: true })
  organizationAssignmentId: string | null;

  @ManyToOne(() => UserOrganizationAssignment, {
    nullable: true,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'organizationAssignmentId' })
  organizationAssignment: Relation<UserOrganizationAssignment> | null;

  // GRANT adds the permission on top of their roles; REMOVE takes away one their roles give.
  @Column({
    type: 'enum',
    enum: PermissionEffect,
    default: PermissionEffect.GRANT,
  })
  effect: PermissionEffect;

  @Column({ type: 'varchar', length: 36, nullable: true })
  grantedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'grantedBy' })
  grantedByUser: Relation<User> | null;

  @Column({ type: 'datetime' })
  grantedAt: Date;

  @Column({ type: 'datetime', nullable: true })
  expiresAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  revokedAt: Date | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  revokedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'revokedBy' })
  revokedByUser: Relation<User> | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt: Date;
}
