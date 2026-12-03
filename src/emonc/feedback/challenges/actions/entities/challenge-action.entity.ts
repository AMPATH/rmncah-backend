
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

import { User } from '../../../../../shared/users/entities/user.entity.js';
import { Challenge } from '../../entities/challenge.entity.js';
import { ChallengeActionStatus } from '../enums/challenge-action-status.enum.js';

@Entity('emoncChallengeActions')
@Index('IDX_emonc_challenge_actions_challenge', ['challengeId'])
@Index('IDX_emonc_challenge_actions_assigned_status', [
  'assignedToId',
  'status',
])
@Index('IDX_emonc_challenge_actions_due_date', ['dueDate'])
export class ChallengeAction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // The challenge this action is intended to address.
  @Column({ type: 'varchar', length: 36 })
  challengeId: string;

  @ManyToOne(() => Challenge, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'challengeId' })
  challenge: Relation<Challenge>;

  // The registered user responsible for carrying out the action.
  @Column({ type: 'varchar', length: 36 })
  assignedToId: string;

  @ManyToOne(() => User, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'assignedToId' })
  assignedTo: Relation<User>;

  // The County Mentor RH or other authorized user who created the action.
  @Column({ type: 'varchar', length: 36 })
  createdById: string;

  @ManyToOne(() => User, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'createdById' })
  createdBy: Relation<User>;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'text' })
  description: string;

  @Column({ type: 'text', nullable: true })
  expectedOutcome: string | null;

  @Column({ type: 'date' })
  dueDate: string;

  @Column({
    type: 'enum',
    enum: ChallengeActionStatus,
    default: ChallengeActionStatus.PENDING,
  })
  status: ChallengeActionStatus;

  // Submitted by the responsible person when the work is done.
  @Column({ type: 'text', nullable: true })
  completionNotes: string | null;

    @Column({ type: 'text', nullable: true })
  reviewNotes: string | null;

  @Column({ type: 'datetime', nullable: true })
  submittedAt: Date | null;

  // Verification is performed by an authorized reviewer.
  @Column({ type: 'varchar', length: 36, nullable: true })
  verifiedById: string | null;

  @ManyToOne(() => User, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'verifiedById' })
  verifiedBy: Relation<User> | null;

  @Column({ type: 'datetime', nullable: true })
  verifiedAt: Date | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt: Date;
}
