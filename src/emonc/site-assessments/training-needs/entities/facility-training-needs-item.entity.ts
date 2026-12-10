import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

import { FacilityTrainingNeedsAssessment } from './facility-training-needs-assessment.entity.js';
import { Recommendation } from '../../recommendations/entities/recommendation.entity.js';
import { TrainingNeedsClassification } from '../enums/training-needs-classification.enum.js';

@Entity('facilityTrainingNeedItems')
@Index(
  'UQ_training_need_item_assessment_recommendation',
  ['trainingNeedsAssessmentId', 'recommendationId'],
  { unique: true },
)
export class FacilityTrainingNeedItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  trainingNeedsAssessmentId: string;

  @ManyToOne(
    () => FacilityTrainingNeedsAssessment,
    { onDelete: 'CASCADE' },
  )
  @JoinColumn({ name: 'trainingNeedsAssessmentId' })
  trainingNeedsAssessment: FacilityTrainingNeedsAssessment;

  @Column({ type: 'varchar', length: 36 })
  recommendationId: string;

  @ManyToOne(() => Recommendation, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'recommendationId' })
  recommendation: Recommendation;

  @Column({
    type: 'enum',
    enum: TrainingNeedsClassification,
    nullable: true,
  })
  classification: TrainingNeedsClassification | null;

  @Column({ type: 'text', nullable: true })
  justification: string | null;

  @Column({ type: 'json', nullable: true })
  targetCadres: string[] | null;

  @Column({ type: 'json', nullable: true })
  competencies: string[] | null;

  @Column({ type: 'json', nullable: true })
  learningObjectives: string[] | null;

  @Column({ type: 'text', nullable: true })
  interventionDetails: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}