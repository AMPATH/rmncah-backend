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

import { CaseRecommendationAssignment } from '../../recommendation-assignments/entities/case-recommendation-assignment.entity.js';
import { User } from '../../../shared/users/entities/user.entity.js';
import { UserRoleAssignment } from '../../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';

import {
  RecommendationEscalationStatus,
  RecommendationEscalationType,
} from '../enums/recommendation-escalation.enum.js';

@Entity('recommendationEscalations')
@Index(
  'UQ_recommendationEscalations_assignment_type',
  ['assignmentId', 'type'],
  { unique: true },
)
@Index('IDX_recommendationEscalations_status', ['status'])
@Index('IDX_recommendationEscalations_coordinator', ['assignedCoordinatorUserId'])
export class RecommendationEscalation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  assignmentId: string;

  @ManyToOne(() => CaseRecommendationAssignment, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'assignmentId' })
  assignment: Relation<CaseRecommendationAssignment>;

  @Column({
    type: 'enum',
    enum: RecommendationEscalationType,
  })
  type: RecommendationEscalationType;

  @Column({
    type: 'enum',
    enum: RecommendationEscalationStatus,
    default: RecommendationEscalationStatus.OPEN,
  })
  status: RecommendationEscalationStatus;

  @Column({ type: 'datetime' })
  escalatedAt: Date;

  @Column({ type: 'varchar', length: 36, nullable: true })
  assignedCoordinatorUserId: string | null;

  @ManyToOne(() => User, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'assignedCoordinatorUserId' })
  assignedCoordinator: Relation<User> | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  coordinatorRoleAssignmentId: string | null;

  @ManyToOne(() => UserRoleAssignment, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'coordinatorRoleAssignmentId' })
  coordinatorRoleAssignment: Relation<UserRoleAssignment> | null;

  @Column({ type: 'datetime', nullable: true })
  resolvedAt: Date | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  resolvedBy: string | null;

  @ManyToOne(() => User, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'resolvedBy' })
  resolver: Relation<User> | null;

  @Column({ type: 'text', nullable: true })
  resolutionReason: string | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt: Date;
}
