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

import { Notification } from './notification.entity.js';
import {
  NotificationDeliveryChannel,
  NotificationDeliveryStatus,
} from '../enums/notification.enum.js';

@Entity('notificationDeliveries')
@Index('IDX_notificationDeliveries_status', ['status'])
@Index('IDX_notificationDeliveries_notificationId', ['notificationId'])
export class NotificationDelivery {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  notificationId: string;

  @ManyToOne(() => Notification, (n) => n.deliveries, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'notificationId' })
  notification: Relation<Notification>;

  @Column({
    type: 'varchar',
    length: 20,
    default: NotificationDeliveryChannel.EMAIL,
  })
  channel: NotificationDeliveryChannel;

  @Column({ type: 'varchar', length: 255 })
  recipientEmail: string;

  @Column({
    type: 'enum',
    enum: NotificationDeliveryStatus,
    default: NotificationDeliveryStatus.PENDING,
  })
  status: NotificationDeliveryStatus;

  @Column({ type: 'int', default: 0 })
  attemptCount: number;

  // Only the worker holding the current claim may finish this attempt.
  @Column({ type: 'varchar', length: 36, nullable: true })
  claimToken: string | null;

  @Column({ type: 'datetime', nullable: true })
  claimExpiresAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  sentAt: Date | null;

  @Column({ type: 'text', nullable: true })
  errorMessage: string | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt: Date;
}
