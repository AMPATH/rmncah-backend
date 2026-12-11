import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  OneToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

import { FacilityAssessment } from '../../facility-assessments/entities/facility-assessment.entity/facility-assessment.entity.js';
import { TrainingNeedsStatus } from '../enums/training-needs-status.enum.js';

@Entity('facilityTrainingNeedsAssessments')
export class FacilityTrainingNeedsAssessment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36, unique: true })
  facilityAssessmentId: string;

  @OneToOne(() => FacilityAssessment, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'facilityAssessmentId' })
  facilityAssessment: FacilityAssessment;

  @Column({ type: 'varchar', length: 36 })
  preparedBy: string;

  @Column({
    type: 'enum',
    enum: TrainingNeedsStatus,
    default: TrainingNeedsStatus.DRAFT,
  })
  status: TrainingNeedsStatus;

  @Column({ type: 'varchar', length: 36, nullable: true })
  submittedBy: string | null;

  @Column({ type: 'datetime', nullable: true })
  submittedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}