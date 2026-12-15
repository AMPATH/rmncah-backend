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

import { Notification } from './notification.entity.js';
import type { Relation } from 'typeorm';

import { NotificationChannel } from '../enums/notification-channel.enum.js';
import { NotificationDeliveryStatus } from '../enums/notification-delivery-status.enum.js';

@Entity('emoncNotificationDeliveries')
@Index(
  'UQ_emonc_notification_deliveries_notification_channel',
  ['notificationId', 'channel'],
  { unique: true },
)
@Index(
  'IDX_emonc_notification_deliveries_status_created',
  ['status', 'createdAt'],
)
export class NotificationDelivery {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  notificationId: string;

  @ManyToOne(() => Notification, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'notificationId' })
  notification: Relation<Notification>;

  @Column({
    type: 'enum',
    enum: NotificationChannel,
  })
  channel: NotificationChannel;

  @Column({
    type: 'enum',
    enum: NotificationDeliveryStatus,
    default: NotificationDeliveryStatus.PENDING,
  })
  status: NotificationDeliveryStatus;

  @Column({ type: 'int', default: 0 })
  attemptCount: number;

  @Column({ type: 'datetime', nullable: true })
  sentAt: Date | null;

  @Column({ type: 'text', nullable: true })
  lastError: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}