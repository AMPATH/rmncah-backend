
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

import { User } from '../../../../shared/users/entities/user.entity.js';
import { Facility } from '../../../../facilities/entities/facility.entity.js';
import { Cohort } from '../../../cohorts/entities/cohort.entity.js';
import { TrainingModule } from '../../../modules/training-modules/entities/training-module.entity.js';
import { Feedback } from '../../entities/feedback.entity.js';

import { ChallengeCategory } from '../enums/challenge-category.enum.js';
import { ChallengePriority } from '../enums/challenge-priority.enum.js';
import { ChallengeStatus } from '../enums/challenge-status.enum.js';

@Entity('emoncChallenges')
@Index('IDX_emonc_challenges_reporter_status', ['reportedById', 'status'])
@Index('IDX_emonc_challenges_facility_status', ['facilityId', 'status'])
@Index('IDX_emonc_challenges_cohort', ['cohortId'])
@Index('IDX_emonc_challenges_feedback', ['feedbackId'])
export class Challenge {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  reportedById: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'reportedById' })
  reportedBy: Relation<User>;

  @Column({ type: 'varchar', length: 36 })
  facilityId: string;

  @ManyToOne(() => Facility, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'facilityId',
    referencedColumnName: 'id',
    foreignKeyConstraintName: 'FK_emonc_challenges_facility',
  })
  facility: Relation<Facility>;

  @Column({ type: 'varchar', length: 36, nullable: true })
  cohortId: string | null;

  @ManyToOne(() => Cohort, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'cohortId',
    referencedColumnName: 'id',
    foreignKeyConstraintName: 'FK_emonc_challenges_cohort',
  })
  cohort: Relation<Cohort> | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  trainingModuleId: string | null;

  @ManyToOne(() => TrainingModule, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'trainingModuleId',
    referencedColumnName: 'id',
    foreignKeyConstraintName: 'FK_emonc_challenges_module',
  })
  trainingModule: Relation<TrainingModule> | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  feedbackId: string | null;

  @ManyToOne(() => Feedback, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'feedbackId',
    referencedColumnName: 'id',
    foreignKeyConstraintName: 'FK_emonc_challenges_feedback',
  })
  feedback: Relation<Feedback> | null;

  @Column({ type: 'enum', enum: ChallengeCategory })
  category: ChallengeCategory;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'text' })
  description: string;

  @Column({
    type: 'enum',
    enum: ChallengePriority,
    default: ChallengePriority.MEDIUM,
  })
  priority: ChallengePriority;

  @Column({
    type: 'enum',
    enum: ChallengeStatus,
    default: ChallengeStatus.REPORTED,
  })
  status: ChallengeStatus;

  @Column({ type: 'varchar', length: 36, nullable: true })
  reviewedById: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reviewedById' })
  reviewedBy: Relation<User> | null;

  @Column({ type: 'datetime', nullable: true })
  reviewedAt: Date | null;

  @Column({ type: 'text', nullable: true })
reviewNotes: string | null;

  @Column({ type: 'text', nullable: true })
  resolutionSummary: string | null;

  @Column({ type: 'datetime', nullable: true })
  resolvedAt: Date | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt: Date;
}
