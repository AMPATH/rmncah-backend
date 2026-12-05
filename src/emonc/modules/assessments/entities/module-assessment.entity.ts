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

import { TrainingModule } from '../../training-modules/entities/training-module.entity.js';
import { ModuleSection } from '../../module-sections/entities/module-section.entity.js';

import { AssessmentQuestion } from './assessment-question.entity.js';
import { AssessmentAttempt } from './assessment-attempt.entity.js';
import { AssessmentType } from '../enums/assessment-type.enum.js';

@Entity('emoncModuleAssessments')
@Index('IDX_module_assessment_module', ['trainingModuleId'])
@Index('IDX_module_assessment_section', ['moduleSectionId'])
@Index('IDX_module_assessment_type', ['type'])
export class ModuleAssessment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({
    type: 'enum',
    enum: AssessmentType,
  })
  type: AssessmentType;

  @Column({ type: 'varchar', length: 36 })
  trainingModuleId: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  moduleSectionId: string | null;

  @Column({
    type: 'decimal',
    precision: 5,
    scale: 2,
    default: 80,
  })
  passMark: number;

  @Column({ type: 'boolean', default: false })
  isPublished: boolean;

  @ManyToOne(
    () => TrainingModule,
    { nullable: false, onDelete: 'CASCADE' },
  )
  @JoinColumn({ name: 'trainingModuleId' })
  trainingModule: Relation<TrainingModule>;

  @ManyToOne(
    () => ModuleSection,
    { nullable: true, onDelete: 'CASCADE' },
  )
  @JoinColumn({ name: 'moduleSectionId' })
  moduleSection: Relation<ModuleSection> | null;

  @OneToMany(
    () => AssessmentQuestion,
    (question) => question.assessment,
  )
  questions: Relation<AssessmentQuestion[]>;

  @OneToMany(
    () => AssessmentAttempt,
    (attempt) => attempt.assessment,
  )
  attempts: Relation<AssessmentAttempt[]>;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt: Date;
}