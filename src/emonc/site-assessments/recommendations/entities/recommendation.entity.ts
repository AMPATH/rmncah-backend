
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

import type { Relation } from 'typeorm';

import { Finding } from '../../findings/entities/finding.entity.js';
import { RecommendationPriority, RecommendationStatus } from '../enums/recommendations.enum.js';




@Entity('assessmentRecommendations')
@Index(['findingId'])
@Index(['status'])
export class Recommendation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'varchar',
    length: 36,
  })
  findingId: string;

  @Column({
    type: 'varchar',
    length: 255,
  })
  title: string;

  @Column({
    type: 'text',
  })
  description: string;

  @Column({
    type: 'enum',
    enum: RecommendationPriority,
    default: RecommendationPriority.MEDIUM,
  })
  priority: RecommendationPriority;

  @Column({
    type: 'enum',
    enum: RecommendationStatus,
    default: RecommendationStatus.PENDING,
  })
  status: RecommendationStatus;

  @Column({
    type: 'date',
    nullable: true,
  })
  targetDate: Date | null;

  @ManyToOne(
    () => Finding,
    { nullable: false, onDelete: 'CASCADE' },
  )
  @JoinColumn({ name: 'findingId' })
  finding: Relation<Finding>;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
