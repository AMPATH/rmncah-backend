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

import { Facility } from '../../../facilities/entities/facility.entity.js';
import { User } from '../../../shared/users/entities/user.entity.js';

/**
 * Who receives a facility's escalated recommendations (normally its PCN
 * Coordinator) and how many days a holder has to accept before the work
 * moves to them. Set by the System Administrator.
 */
@Entity('escalationMatrix')
@Index('IDX_escalationMatrix_facilityId', ['facilityId'])
@Index('IDX_escalationMatrix_escalateToUserId', ['escalateToUserId'])
export class EscalationMatrix {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 36 })
  facilityId!: string;

  @ManyToOne(() => Facility, { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'facilityId' })
  facility!: Relation<Facility>;

  @Column({ type: 'varchar', length: 36 })
  escalateToUserId!: string;

  @ManyToOne(() => User, { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'escalateToUserId' })
  escalateToUser!: Relation<User>;

  @Column({ type: 'int', default: 3 })
  acceptanceDays!: number;

  @Column({ type: 'date' })
  activeFrom!: string;

  @Column({ type: 'date', nullable: true })
  activeTo!: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  createdBy!: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  updatedBy!: string | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt!: Date;
}
