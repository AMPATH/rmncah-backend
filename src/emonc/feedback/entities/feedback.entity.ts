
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

import { User } from '../../../shared/users/entities/user.entity.js';
import { Cohort } from '../../cohorts/entities/cohort.entity.js';
import { TrainingModule } from '../../modules/training-modules/entities/training-module.entity.js';

import { FeedbackCategory } from '../enums/feedback-category.enum.js';
import { FeedbackStatus } from '../enums/feedback-status.enum.js';

@Entity('emoncFeedback')
@Index('IDX_emonc_feedback_submitter_status', ['submittedById', 'status'])
@Index('IDX_emonc_feedback_cohort', ['cohortId'])
@Index('IDX_emonc_feedback_module', ['trainingModuleId'])
export class Feedback {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  submittedById: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'submittedById' })
  submittedBy: Relation<User>;

  @Column({
    type: 'enum',
    enum: FeedbackCategory,
  })
  category: FeedbackCategory;

  @Column({ type: 'varchar', length: 200 })
  subject: string;

  @Column({ type: 'text' })
  description: string;

  @Column({
    type: 'enum',
    enum: FeedbackStatus,
    default: FeedbackStatus.SUBMITTED,
  })
  status: FeedbackStatus;

  @Column({ type: 'varchar', length: 36, nullable: false })
  cohortId: string;

  @ManyToOne(() => Cohort, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'cohortId' })
  cohort: Relation<Cohort>;

  @Column({ type: 'varchar', length: 36, nullable: false })
  trainingModuleId: string;

  @ManyToOne(() => TrainingModule, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'trainingModuleId' })
  trainingModule: Relation<TrainingModule>;

  @Column({ type: 'varchar', length: 36, nullable: true })
  reviewedById: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reviewedById' })
  reviewedBy: Relation<User> | null;

  @Column({ type: 'datetime', nullable: true })
  reviewedAt: Date | null;

  @Column({ type: 'text', nullable: true })
  response: string | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt: Date;
}
