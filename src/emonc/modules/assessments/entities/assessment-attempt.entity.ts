import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import type { Relation } from 'typeorm';

import { ModuleAssessment } from './module-assessment.entity.js';
import { Progress } from '../../../progress/entities/progress.entity.js';
import { User } from '../../../../shared/users/entities/user.entity.js';

import { AttemptStatus } from '../enums/attempt-status.enum.js';
import { AssessmentAttemptAnswer } from './assessment-attempt-answer.entity.js';

@Entity('emoncAssessmentAttempts')
@Index('IDX_assessment_attempt_mentee', ['menteeId'])
@Index('IDX_assessment_attempt_assessment', ['assessmentId'])
@Index(
  'UQ_assessment_attempt_number',
  ['assessmentId', 'menteeId', 'attemptNumber'],
  { unique: true },
)
export class AssessmentAttempt {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  assessmentId: string;

  @Column({ type: 'varchar', length: 36 })
  menteeId: string;

  @Column({ type: 'varchar', length: 36 })
  progressId: string;

  @Column({ type: 'int' })
  attemptNumber: number;

  @Column({
    type: 'decimal',
    precision: 5,
    scale: 2,
    default: 0,
  })
  score: number;

  @Column({
    type: 'decimal',
    precision: 5,
    scale: 2,
    default: 80,
  })
  passMark: number;

  @Column({
    type: 'enum',
    enum: AttemptStatus,
    default: AttemptStatus.IN_PROGRESS,
  })
  status: AttemptStatus;

  @Column({ type: 'datetime', nullable: true })
  startedAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  submittedAt: Date | null;

  @ManyToOne(
    () => ModuleAssessment,
    (assessment) => assessment.attempts,
    { nullable: false, onDelete: 'CASCADE' },
  )
  @JoinColumn({ name: 'assessmentId' })
  assessment: Relation<ModuleAssessment>;

  @ManyToOne(
    () => User,
    { nullable: false, onDelete: 'RESTRICT' },
  )
  @JoinColumn({ name: 'menteeId' })
  mentee: Relation<User>;

  @ManyToOne(
    () => Progress,
    { nullable: false, onDelete: 'CASCADE' },
  )
  @JoinColumn({ name: 'progressId' })
  progress: Relation<Progress>;

  @OneToMany(
    () => AssessmentAttemptAnswer,
    (answer) => answer.attempt,
  )
  answers: Relation<AssessmentAttemptAnswer[]>;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt: Date;
}