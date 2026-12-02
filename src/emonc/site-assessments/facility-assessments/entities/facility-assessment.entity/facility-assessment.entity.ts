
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
import { FacilityAssessmentStatus } from '../../enums/facility-assessment.enum.js';
import { Facility } from '../../../../../facilities/entities/facility.entity.js';
import { AssessmentTemplate } from '../../../templates/entities/assessment-template.entity.js';




@Entity('facilityAssessments')
@Index(['facilityId', 'createdAt'])
@Index(['templateId'])
export class FacilityAssessment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

 @Column({ type: 'varchar', length: 36 })
facilityId: string;

@Column({ type: 'varchar', length: 36 })
templateId: string;

  @Column({
    type: 'enum',
    enum: FacilityAssessmentStatus,
    default: FacilityAssessmentStatus.DRAFT,
  })
  status: FacilityAssessmentStatus;

  @Column({ type: 'decimal', precision: 5, scale: 2, nullable: true })
  overallScore: number | null;

  @Column({ type: 'datetime', nullable: true })
  startedAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  submittedAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  completedAt: Date | null;

  @ManyToOne(() => Facility, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'facilityId' })
  facility: Relation<Facility>;

  @ManyToOne(() => AssessmentTemplate, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'templateId' })
  template: Relation<AssessmentTemplate>;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
