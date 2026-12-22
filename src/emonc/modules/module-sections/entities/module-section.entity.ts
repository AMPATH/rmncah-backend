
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

@Entity('module_sections')
@Index(['trainingModuleId', 'displayOrder'])
export class ModuleSection {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'int' })
  displayOrder: number;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @Column({ type: 'varchar', length: 500, nullable: true })
  storageKey: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  fileName: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  mimeType: string | null;

  @Column({ type: 'int', nullable: true })
  fileSize: number | null;

  @Column({ type: 'varchar', length: 36 })
  trainingModuleId: string;
  @Column({
  type: 'json',
  nullable: true,
})
content: {
  blocks: Array<{
    type: string;
    [key: string]: unknown;
  }>;
} | null;

  @ManyToOne(
    () => TrainingModule,
    (trainingModule) => trainingModule.sections,
    {
      nullable: false,
      onDelete: 'CASCADE',
    },
  )
  @JoinColumn({
    name: 'trainingModuleId',
    referencedColumnName: 'id',
  })
  trainingModule: Relation<TrainingModule>;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt: Date;
}
