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

import { ModuleAssessment } from './module-assessment.entity.js';
import { QuestionType } from '../enums/question-type.enum.js';

@Entity('emoncAssessmentQuestions')
@Index('IDX_assessment_question_assessment', ['assessmentId'])
@Index('IDX_assessment_question_order', ['assessmentId', 'displayOrder'])
export class AssessmentQuestion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  assessmentId: string;

  @Column({ type: 'text' })
  questionText: string;

  @Column({
    type: 'enum',
    enum: QuestionType,
  })
  type: QuestionType;

  // Used by MULTIPLE_CHOICE questions.
  // Example: ["Option A", "Option B", "Option C", "Option D"]
  @Column({ type: 'json', nullable: true })
  options: string[] | null;

  // Correct option text for MULTIPLE_CHOICE,
  // or "TRUE"/"FALSE" for TRUE_FALSE.
  // Never expose this field in mentee question responses.
  @Column({ type: 'varchar', length: 500 })
  correctAnswer: string;

  @Column({ type: 'int', default: 1 })
  points: number;

  @Column({ type: 'int', default: 1 })
  displayOrder: number;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @ManyToOne(
    () => ModuleAssessment,
    (assessment) => assessment.questions,
    { nullable: false, onDelete: 'CASCADE' },
  )
  @JoinColumn({ name: 'assessmentId' })
  assessment: Relation<ModuleAssessment>;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt: Date;
}