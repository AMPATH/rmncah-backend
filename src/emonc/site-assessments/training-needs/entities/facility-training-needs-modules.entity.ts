import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';

import { TrainingModule } from '../../../modules/training-modules/entities/training-module.entity.js';
import { FacilityTrainingNeedItem } from './facility-training-needs-item.entity.js';

@Entity('facilityTrainingNeedModules')
@Index(
  'UQ_training_need_module_item_module',
  ['trainingNeedItemId', 'trainingModuleId'],
  { unique: true },
)
export class FacilityTrainingNeedModule {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  trainingNeedItemId: string;

  @ManyToOne(
    () => FacilityTrainingNeedItem,
    { onDelete: 'CASCADE' },
  )
  @JoinColumn({ name: 'trainingNeedItemId' })
  trainingNeedItem: FacilityTrainingNeedItem;

  @Column({ type: 'varchar', length: 36 })
  trainingModuleId: string;

  @ManyToOne(() => TrainingModule, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'trainingModuleId' })
  trainingModule: TrainingModule;

  @CreateDateColumn()
  createdAt: Date;
}