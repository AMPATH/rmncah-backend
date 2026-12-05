import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import type { Relation } from 'typeorm';

import { AssessmentAttempt } from './assessment-attempt.entity.js';
import { AssessmentQuestion } from './assessment-question.entity.js';

@Entity('emoncAssessmentAttemptAnswers')
@Index(
  'UQ_assessment_attempt_question',
  ['attemptId', 'questionId'],
  { unique: true },
)
export class AssessmentAttemptAnswer {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  attemptId: string;

  @Column({ type: 'varchar', length: 36 })
  questionId: string;

  @Column({ type: 'text' })
  submittedAnswer: string;

  @Column({ type: 'boolean', default: false })
  isCorrect: boolean;

  @Column({ type: 'int', default: 0 })
  earnedPoints: number;

  @Column({ type: 'int' })
  maxPoints: number;

  @ManyToOne(
    () => AssessmentAttempt,
    (attempt) => attempt.answers,
    { nullable: false, onDelete: 'CASCADE' },
  )
  @JoinColumn({ name: 'attemptId' })
  attempt: Relation<AssessmentAttempt>;

  @ManyToOne(
    () => AssessmentQuestion,
    { nullable: false, onDelete: 'RESTRICT' },
  )
  @JoinColumn({ name: 'questionId' })
  question: Relation<AssessmentQuestion>;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;
}