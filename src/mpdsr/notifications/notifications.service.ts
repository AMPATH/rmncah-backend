import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Brackets, QueryFailedError, Repository } from 'typeorm';

import { EmailService } from '../../shared/email/email.service.js';
import { User } from '../../shared/users/entities/user.entity.js';
import { AccountStatus } from '../../shared/users/enum/users.enum.js';

import { Notification } from './entities/notification.entity.js';
import { NotificationDelivery } from './entities/notification-delivery.entity.js';
import {
  NotificationDeliveryChannel,
  NotificationDeliveryStatus,
  NotificationEvent,
  NotificationResourceType,
} from './enums/notification.enum.js';

export interface NotifyInput {
  recipientUserId: string;
  event: NotificationEvent;
  title: string;
  message: string;
  resourceType?: NotificationResourceType;
  resourceId?: string;
  actionPath?: string;
  /** Same (recipient, event, dedupeKey) is only ever created once. */
  dedupeKey?: string;
  /** Defaults to true. */
  sendEmail?: boolean;
}

const MAX_DELIVERY_ATTEMPTS = 5;
const CLAIM_TTL_MS = 10 * 60 * 1000;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepository: Repository<Notification>,
    @InjectRepository(NotificationDelivery)
    private readonly deliveryRepository: Repository<NotificationDelivery>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly emailService: EmailService,
    private readonly configService: ConfigService,
  ) {}

  // CREATION

  /**
   * Saves the in-app notification, then tries the email.
   * Never throws: a notification problem must not roll back or fail a
   * workflow action. Email failure never removes the in-app notification.
   */
  async notify(input: NotifyInput): Promise<Notification | null> {
    try {
      const recipient = await this.userRepository.findOne({
        where: { id: input.recipientUserId },
      });

      if (!recipient || recipient.status !== AccountStatus.ACTIVE) {
        return null;
      }

      const dedupeKey = input.dedupeKey ?? null;

      if (dedupeKey) {
        const existing = await this.notificationRepository.findOne({
          where: {
            recipientUserId: recipient.id,
            event: input.event,
            dedupeKey,
          },
          select: { id: true },
        });

        if (existing) return null;
      }

      let notification: Notification;

      try {
        notification = await this.notificationRepository.save(
          this.notificationRepository.create({
            recipientUserId: recipient.id,
            event: input.event,
            title: input.title,
            message: input.message,
            resourceType: input.resourceType ?? null,
            resourceId: input.resourceId ?? null,
            actionPath: input.actionPath ?? null,
            dedupeKey,
            isRead: false,
            readAt: null,
          }),
        );
      } catch (error) {
        // A concurrent worker inserted the same event first.
        if (this.isDuplicateEntry(error)) return null;
        throw error;
      }

      const email = recipient.email?.trim().toLowerCase();

      if (input.sendEmail !== false && email) {
        const delivery = await this.deliveryRepository.save(
          this.deliveryRepository.create({
            notificationId: notification.id,
            channel: NotificationDeliveryChannel.EMAIL,
            recipientEmail: email,
            status: NotificationDeliveryStatus.PENDING,
            attemptCount: 0,
          }),
        );

        await this.attemptDelivery(delivery.id);
      }

      return notification;
    } catch (error) {
      this.logger.error(
        `Could not create notification ${input.event} for ${input.recipientUserId}`,
        error instanceof Error ? error.stack : String(error),
      );
      return null;
    }
  }

  // EMAIL DELIVERY

  /** Claims a delivery row and sends it. Safe to call from many workers. */
  async attemptDelivery(deliveryId: string): Promise<void> {
    const claimToken = randomUUID();
    const now = new Date();

    const claim = await this.deliveryRepository
      .createQueryBuilder()
      .update(NotificationDelivery)
      .set({
        status: NotificationDeliveryStatus.PROCESSING,
        claimToken,
        claimExpiresAt: new Date(now.getTime() + CLAIM_TTL_MS),
        attemptCount: () => '`attemptCount` + 1',
      })
      .where('id = :id', { id: deliveryId })
      .andWhere('status <> :sent', { sent: NotificationDeliveryStatus.SENT })
      .andWhere(
        '(status <> :processing OR claimExpiresAt IS NULL OR claimExpiresAt <= :now)',
        { processing: NotificationDeliveryStatus.PROCESSING, now },
      )
      .execute();

    if (!claim.affected) return;

    const delivery = await this.deliveryRepository.findOne({
      where: { id: deliveryId },
      relations: { notification: true },
    });

    if (!delivery?.notification) return;

    try {
      await this.emailService.sendEmail({
        to: delivery.recipientEmail,
        subject: delivery.notification.title,
        text: this.buildEmailBody(delivery.notification),
      });

      await this.finishDelivery(deliveryId, claimToken, {
        status: NotificationDeliveryStatus.SENT,
        sentAt: new Date(),
        errorMessage: null,
      });
    } catch (error) {
      await this.finishDelivery(deliveryId, claimToken, {
        status: NotificationDeliveryStatus.FAILED,
        errorMessage: error instanceof Error ? error.message : String(error),
      });

      this.logger.error(
        `Email delivery ${deliveryId} failed`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /** Called by the scheduler: failed, stale-pending and crashed deliveries. */
  async retryPendingDeliveries(limit = 50): Promise<number> {
    const now = new Date();
    const pendingCutoff = new Date(now.getTime() - 60 * 1000);

    const candidates = await this.deliveryRepository
      .createQueryBuilder('delivery')
      .select('delivery.id', 'id')
      .where('delivery.attemptCount < :max', { max: MAX_DELIVERY_ATTEMPTS })
      .andWhere(
        new Brackets((qb) => {
          qb.where('delivery.status = :failed', {
            failed: NotificationDeliveryStatus.FAILED,
          })
            .orWhere(
              '(delivery.status = :pending AND delivery.createdAt <= :pendingCutoff)',
              {
                pending: NotificationDeliveryStatus.PENDING,
                pendingCutoff,
              },
            )
            .orWhere(
              '(delivery.status = :processing AND delivery.claimExpiresAt <= :now)',
              {
                processing: NotificationDeliveryStatus.PROCESSING,
                now,
              },
            );
        }),
      )
      .orderBy('delivery.createdAt', 'ASC')
      .limit(limit)
      .getRawMany<{ id: string }>();

    for (const { id } of candidates) {
      await this.attemptDelivery(id);
    }

    return candidates.length;
  }

  // INBOX

  async findForUser(
    userId: string,
    options: { page: number; limit: number; unreadOnly?: boolean },
  ) {
    const page = Math.max(1, options.page);
    const limit = Math.min(100, Math.max(1, options.limit));

    const [data, total] = await this.notificationRepository.findAndCount({
      where: {
        recipientUserId: userId,
        ...(options.unreadOnly ? { isRead: false } : {}),
      },
      order: { createdAt: 'DESC', id: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      data: data.map((item) => this.toResponse(item)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async countUnread(userId: string): Promise<{ unreadCount: number }> {
    const unreadCount = await this.notificationRepository.count({
      where: { recipientUserId: userId, isRead: false },
    });

    return { unreadCount };
  }

  async markRead(userId: string, notificationId: string) {
    // Ownership is part of the lookup: other users' rows look "not found".
    const notification = await this.notificationRepository.findOne({
      where: { id: notificationId, recipientUserId: userId },
    });

    if (!notification) {
      throw new NotFoundException('Notification was not found.');
    }

    if (!notification.isRead) {
      notification.isRead = true;
      notification.readAt = new Date();
      await this.notificationRepository.save(notification);
    }

    return this.toResponse(notification);
  }

  async markAllRead(userId: string): Promise<{ updated: number }> {
    const result = await this.notificationRepository
      .createQueryBuilder()
      .update(Notification)
      .set({ isRead: true, readAt: new Date() })
      .where('recipientUserId = :userId', { userId })
      .andWhere('isRead = :isRead', { isRead: false })
      .execute();

    return { updated: result.affected ?? 0 };
  }

  // HELPERS

  private toResponse(notification: Notification) {
    return {
      id: notification.id,
      event: notification.event,
      title: notification.title,
      message: notification.message,
      resourceType: notification.resourceType,
      resourceId: notification.resourceId,
      actionPath: notification.actionPath,
      isRead: notification.isRead,
      readAt: notification.readAt,
      createdAt: notification.createdAt,
    };
  }

  private buildEmailBody(notification: Notification): string {
    const baseUrl = this.configService
      .getOrThrow<string>('FRONTEND_URL')
      .replace(/\/+$/, '');

    const link = notification.actionPath
      ? `${baseUrl}${notification.actionPath}`
      : baseUrl;

    return `${notification.message}\n\nOpen in the system: ${link}`;
  }

  private async finishDelivery(
    deliveryId: string,
    claimToken: string,
    values: Partial<NotificationDelivery>,
  ): Promise<void> {
    await this.deliveryRepository
      .createQueryBuilder()
      .update(NotificationDelivery)
      .set({ ...values, claimToken: null, claimExpiresAt: null })
      .where('id = :id AND claimToken = :claimToken', {
        id: deliveryId,
        claimToken,
      })
      .andWhere('status = :processing', {
        processing: NotificationDeliveryStatus.PROCESSING,
      })
      .execute();
  }

  private isDuplicateEntry(error: unknown): boolean {
    return (
      error instanceof QueryFailedError &&
      (error as QueryFailedError & { driverError?: { code?: string } })
        .driverError?.code === 'ER_DUP_ENTRY'
    );
  }
}
