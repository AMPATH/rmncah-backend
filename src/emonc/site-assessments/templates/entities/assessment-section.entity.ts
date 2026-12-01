
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';

import type { Relation } from 'typeorm';

import { AssessmentTemplate } from './assessment-template.entity.js';
import { AssessmentQuestion } from './assessment-question.entity.js';

@Entity('assessmentSections')
@Index(['templateId', 'code'], { unique: true })
@Index(['templateId', 'order'])
export class AssessmentSection {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'varchar',
    length: 36,
  })
  templateId: string;

  @Column({
    type: 'varchar',
    length: 100,
  })
  code: string;

  @Column({
    type: 'varchar',
    length: 200,
  })
  title: string;

  @Column({
    type: 'text',
    nullable: true,
  })
  description: string | null;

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
  isActive: boolean;

  // Relationships

  @ManyToOne(
    () => AssessmentTemplate,
    (template) => template.sections,
    {
      nullable: false,
      onDelete: 'RESTRICT',
    },
  )
  @JoinColumn({ name: 'templateId' })
  template: Relation<AssessmentTemplate>;

  @OneToMany(
    () => AssessmentQuestion,
    (question) => question.section,
  )
  questions: Relation<AssessmentQuestion[]>;

  // Timestamps

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
