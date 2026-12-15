
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';

import type { Relation } from 'typeorm';

import { User } from '../../../shared/users/entities/user.entity.js';
import { NotificationDelivery } from './notification-delivery.entity.js';

import { NotificationType } from '../enums/notification-type.enum.js';

@Entity('emoncNotifications')
@Index('IDX_emonc_notifications_recipient_created', [
  'recipientId',
  'createdAt',
])
@Index('IDX_emonc_notifications_recipient_read', [
  'recipientId',
  'isRead',
])
@Index(
  'UQ_emonc_notifications_recipient_type_dedupe',
  ['recipientId', 'type', 'dedupeKey'],
  { unique: true },
)
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  recipientId: string;

  @ManyToOne(() => User, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'recipientId' })
  recipient: Relation<User>;

  @Column({
    type: 'enum',
    enum: NotificationType,
  })
  type: NotificationType;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({ type: 'text' })
  message: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  entityType: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  entityId: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  actionUrl: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  dedupeKey: string | null;

  @Column({ type: 'boolean', default: false })
  isRead: boolean;

  @Column({ type: 'datetime', nullable: true })
  readAt: Date | null;

  @OneToMany(
    () => NotificationDelivery,
    (delivery) => delivery.notification,
  )
  deliveries: Relation<NotificationDelivery[]>;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;
}
