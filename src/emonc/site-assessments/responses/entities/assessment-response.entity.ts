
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
import { FacilityAssessment } from '../../facility-assessments/entities/facility-assessment.entity/facility-assessment.entity.js';
import { AssessmentQuestion } from '../../templates/entities/assessment-question.entity.js';


@Entity('assessmentResponses')
@Index(['facilityAssessmentId', 'questionId'], { unique: true })
@Index(['questionId'])
export class AssessmentResponse {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  facilityAssessmentId: string;

  @Column({ type: 'varchar', length: 36 })
  questionId: string;

  @Column({ type: 'json', nullable: true })
  answer: unknown | null;
//relationships
  @ManyToOne(
    () => FacilityAssessment,
    { nullable: false, onDelete: 'CASCADE' },
  )
  @JoinColumn({ name: 'facilityAssessmentId' })
  facilityAssessment: Relation<FacilityAssessment>;

  @ManyToOne(
    () => AssessmentQuestion,
    { nullable: false, onDelete: 'RESTRICT' },
  )
  @JoinColumn({ name: 'questionId' })
  question: Relation<AssessmentQuestion>;
//timestamps
  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
