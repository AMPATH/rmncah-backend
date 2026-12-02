
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';

import type { Relation } from 'typeorm';

import { AssessmentSection } from './assessment-section.entity.js';
import { AssessmentQuestionType } from '../enums/assessment-question.enum.js';



@Entity('assessmentQuestions')
@Index(['sectionId', 'code'], { unique: true })
@Index(['sectionId', 'order'])
export class AssessmentQuestion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'varchar',
    length: 36,
  })
  sectionId: string;

  @Column({
    type: 'varchar',
    length: 100,
  })
  code: string;

  @Column({
    type: 'text',
  })
  question: string;

  @Column({
    type: 'enum',
    enum: AssessmentQuestionType,
  })
  type: AssessmentQuestionType;

  @Column({
    type: 'int',
  })
  order: number;

  @Column({
    type: 'boolean',
    default: true,
  })
  isRequired: boolean;

  @Column({
    type: 'boolean',
    default: true,
  })
  isAnswerable: boolean;

  @Column({
    type: 'json',
    nullable: true,
  })
  configuration: Record<string, unknown> | null;

  // Relationships

  @ManyToOne(
    () => AssessmentSection,
    (section) => section.questions,
    {
      nullable: false,
      onDelete: 'RESTRICT',
    },
  )
  @JoinColumn({ name: 'sectionId' })
  section: Relation<AssessmentSection>;

  // Timestamps

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
