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

@Entity('notifications')
@Index('IDX_notifications_recipient_read_created', [
  'recipientUserId',
  'isRead',
  'createdAt',
])
@Index(
  'UQ_notifications_recipient_event_dedupe',
  ['recipientUserId', 'event', 'dedupeKey'],
  { unique: true },
)
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  recipientUserId: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'recipientUserId' })
  recipient: Relation<User>;

  @Column({ type: 'varchar', length: 60 })
  event: string;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({ type: 'text' })
  message: string;

  @Column({ type: 'varchar', length: 40, nullable: true })
  resourceType: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  resourceId: string | null;

  // Relative frontend path
  @Column({ type: 'varchar', length: 255, nullable: true })
  actionPath: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  dedupeKey: string | null;

  @Column({ type: 'boolean', default: false })
  isRead: boolean;

  @Column({ type: 'datetime', nullable: true })
  readAt: Date | null;

  @OneToMany(() => NotificationDelivery, (delivery) => delivery.notification)
  deliveries: Relation<NotificationDelivery[]>;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;
}
