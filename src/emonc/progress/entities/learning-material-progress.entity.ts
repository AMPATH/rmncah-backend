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

import { Progress } from './progress.entity.js';
import { LearningMaterialProgressStatus } from '../enums/learning-progress-status.enum.js';
import { LearningMaterial } from '../../modules/learning-materials/entities/learning-material.entity.js';

@Entity('learningMaterialProgress')
@Index(
  'UQ_material_progress_progress_material',
  ['progressId', 'learningMaterialId'],
  { unique: true },
)
@Index('IDX_material_progress_progress', ['progressId'])
export class LearningMaterialProgress {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'varchar',
    length: 36,
  })
  progressId: string;

  @Column({
    type: 'varchar',
    length: 36,
  })
  learningMaterialId: string;

  @Column({
    type: 'decimal',
    precision: 5,
    scale: 2,
    default: 0,
  })
  watchedPercentage: number;

  @Column({
    type: 'int',
    nullable: true,
  })
  durationSeconds: number | null;

  @Column({
    type: 'int',
    default: 0,
  })
  lastPositionSeconds: number;

  @Column({
    type: 'enum',
    enum: LearningMaterialProgressStatus,
    default: LearningMaterialProgressStatus.NOT_STARTED,
  })
  status: LearningMaterialProgressStatus;

  @Column({
    type: 'datetime',
    nullable: true,
  })
  startedAt: Date | null;

  @Column({
    type: 'datetime',
    nullable: true,
  })
  completedAt: Date | null;

  @ManyToOne(
    () => Progress,
    { nullable: false, onDelete: 'CASCADE' },
  )
  @JoinColumn({
    name: 'progressId',
    referencedColumnName: 'id',
  })
  progress: Relation<Progress>;

  @ManyToOne(
    () => LearningMaterial,
    { nullable: false, onDelete: 'RESTRICT' },
  )
  @JoinColumn({
    name: 'learningMaterialId',
    referencedColumnName: 'id',
  })
  learningMaterial: Relation<LearningMaterial>;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt: Date;
}