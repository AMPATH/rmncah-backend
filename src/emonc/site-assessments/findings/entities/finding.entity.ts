
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  Relation
} from 'typeorm';

import { FacilityAssessment } from '../../facility-assessments/entities/facility-assessment.entity/facility-assessment.entity.js';
import { AssessmentSection } from '../../templates/entities/assessment-section.entity.js';
import { AssessmentQuestion } from '../../templates/entities/assessment-question.entity.js';
import { FindingSource, FindingStatus } from '../enums/findings.enum.js';



@Entity('assessmentFindings')
@Index(['facilityAssessmentId'])
@Index(['sectionId'])
@Index(['questionId'])
export class Finding {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  facilityAssessmentId: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  sectionId: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  questionId: string | null;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({ type: 'text' })
  description: string;

  @Column({
    type: 'enum',
    enum: FindingSource,
    default: FindingSource.MANUAL,
  })
  source: FindingSource;

  @Column({
    type: 'enum',
    enum: FindingStatus,
    default: FindingStatus.OPEN,
  })
  status: FindingStatus;

  @ManyToOne(() => FacilityAssessment, {
    nullable: false,
    onDelete: 'CASCADE',
  })

  @JoinColumn({ name: 'facilityAssessmentId' })
  facilityAssessment: Relation <FacilityAssessment>|null;

  @ManyToOne(() => AssessmentSection, {
    nullable: true,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'sectionId' })
  section: Relation<AssessmentSection> | null;

  @ManyToOne(() => AssessmentQuestion, {
    nullable: true,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'questionId' })
  question: Relation<AssessmentQuestion> | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
