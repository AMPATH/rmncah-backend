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
import { RecommendationEscalation } from './recommendation-escalation.entity.js';
import { User } from '../../../shared/users/entities/user.entity.js';

import {
  RecommendationEscalationNotificationEvent,
  RecommendationEscalationNotificationStatus,
} from '../enums/recommendation-escalation.enum.js';

@Entity('recommendationEscalationNotifications')
@Index(
  'UQ_recEscNotif_assignment_event_recipient_ref',
  ['assignmentId', 'event', 'recipientEmail', 'referenceId'],
  { unique: true },
)
@Index('IDX_recommendationEscalationNotifications_status', ['status'])
export class RecommendationEscalationNotification {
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

  @Column({ type: 'varchar', length: 36, nullable: true })
  escalationId: string | null;

  @ManyToOne(() => RecommendationEscalation, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'escalationId' })
  escalation: Relation<RecommendationEscalation> | null;

  @Column({
    type: 'enum',
    enum: RecommendationEscalationNotificationEvent,
  })
  event: RecommendationEscalationNotificationEvent;

  // GENERAL for ordinary events; completion submission UUID for
  // submission-specific notifications.
  @Column({ type: 'varchar', length: 36, default: 'GENERAL' })
  referenceId: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  recipientUserId: string | null;

  @ManyToOne(() => User, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'recipientUserId' })
  recipient: Relation<User> | null;

  @Column({ type: 'varchar', length: 255 })
  recipientEmail: string;

  @Column({
    type: 'enum',
    enum: RecommendationEscalationNotificationStatus,
    default: RecommendationEscalationNotificationStatus.PENDING,
  })
  status: RecommendationEscalationNotificationStatus;

  // A claim token ensures only the worker holding the current claim
  // can complete or fail this notification attempt.
  @Column({ type: 'varchar', length: 36, nullable: true })
  claimToken: string | null;

  // Expired claims can be recovered if a worker crashes during delivery.
  @Column({ type: 'datetime', nullable: true })
  claimExpiresAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  sentAt: Date | null;

  @Column({ type: 'text', nullable: true })
  errorMessage: string | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt: Date;
}
