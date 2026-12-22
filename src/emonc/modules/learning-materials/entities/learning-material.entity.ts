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

import { TrainingModule } from '../../training-modules/entities/training-module.entity.js';
import { LearningMaterialType } from '../enums/learning-material-type.enum.js';

@Entity('learning_materials')
@Index('IDX_learning_materials_trainingModuleId', ['trainingModuleId'])
export class LearningMaterial {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({
    type: 'enum',
    enum: LearningMaterialType,
  })
  type: LearningMaterialType;

  // Used for uploaded e-books and slides.
  @Column({ type: 'varchar', length: 500, nullable: true })
  fileUrl: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  storageKey: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  fileName: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  mimeType: string | null;

  @Column({ type: 'bigint', nullable: true })
  fileSize: number | null;

  // Used for external video links.
  @Column({ type: 'varchar', length: 1000, nullable: true })
  externalUrl: string | null;

  // Used to track video playback progress.
  @Column({ type: 'int', nullable: true })
  durationSeconds: number | null;

  @Column({ type: 'boolean', default: true })
  isRequired: boolean;

  @Column({ type: 'int', default: 1 })
  displayOrder: number;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @Column({ type: 'varchar', length: 36 })
  trainingModuleId: string;

  @ManyToOne(
    () => TrainingModule,
    (trainingModule) => trainingModule.learningMaterials,
    {
      nullable: false,
      onDelete: 'CASCADE',
    },
  )
  @JoinColumn({
    name: 'trainingModuleId',
    referencedColumnName: 'id',
    foreignKeyConstraintName: 'FK_learning_materials_training_module',
  })
  trainingModule: Relation<TrainingModule>;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt: Date;
}
