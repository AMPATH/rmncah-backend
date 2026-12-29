import { User } from '../../shared/users/entities/user.entity.js';

import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
  OneToOne,
  JoinColumn,
} from 'typeorm';

export enum SystemBootstrapStatus {
  COMPLETED = 'COMPLETED',
}

@Entity('systemBootstrap')
export class SystemBootstrap {
  @PrimaryColumn({ type: 'varchar', length: 50 })
  bootstrapKey: string;

  @Column({ type: 'varchar', length: 36 })
  initialAdminUserId: string;

  @OneToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'initialAdminUserId',
    foreignKeyConstraintName: 'FK_system_bootstrap_initialAdminUserId',
  })
  initialAdminUser: User;

  @Column({
    type: 'varchar',
    length: 30,
    default: SystemBootstrapStatus.COMPLETED,
  })
  status: SystemBootstrapStatus;

  @CreateDateColumn({ type: 'datetime', precision: 6 })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime', precision: 6 })
  updatedAt: Date;
}
