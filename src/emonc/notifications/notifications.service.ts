
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import { randomUUID } from 'node:crypto';

import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  In,
  LessThan,
  Repository,
} from 'typeorm';

import {
  Cron,
  CronExpression,
} from '@nestjs/schedule';

import { Notification } from './entities/notification.entity.js';
import { NotificationDelivery } from './entities/notification-delivery.entity.js';

import { CreateNotificationDto } from './dto/create-notification.dto.js';

import { NotificationChannel } from './enums/notification-channel.enum.js';
import { NotificationDeliveryStatus } from './enums/notification-delivery-status.enum.js';

import { User } from '../../shared/users/entities/user.entity.js';
import { AccountStatus } from '../../shared/users/enum/users.enum.js';

import { EmailService } from '../../shared/email/email.service.js';

interface CreateNotificationOptions {
  sendEmail?: boolean;
  dedupeKey?: string;
}

type NotificationContent = Omit<CreateNotificationDto, 'recipientId'>;

interface NotificationCreationResult {
  notifications: Notification[];
  newlyCreatedNotifications: Notification[];
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  private readonly maxEmailAttempts = 5;
  private readonly emailRetryBatchSize = 50;

  constructor(
    private readonly dataSource: DataSource,

    @InjectRepository(Notification)
    private readonly notificationRepository: Repository<Notification>,

    @InjectRepository(NotificationDelivery)
    private readonly deliveryRepository: Repository<NotificationDelivery>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    private readonly emailService: EmailService,

    private readonly configService: ConfigService,
  ) {}

  /**
   * Create a notification for one recipient.
   */
  async createNotification(
    dto: CreateNotificationDto,
    options: CreateNotificationOptions = {},
  ): Promise<Notification> {
    const notifications = await this.createForRecipients(
      [dto.recipientId],
      {
        type: dto.type,
        title: dto.title,
        message: dto.message,
        entityType: dto.entityType,
        entityId: dto.entityId,
        actionUrl: dto.actionUrl,
      },
      options,
    );

    if (!notifications[0]) {
      throw new NotFoundException(
        'Active notification recipient not found.',
      );
    }

    return notifications[0];
  }

  /**
   * Create the same notification for multiple recipients.
   *
   * When a dedupeKey is supplied, the unique database constraint
   * prevents the same event from creating duplicate notifications
   * for the same recipient and notification type.
   */
  async createForRecipients(
    recipientIds: string[],
    content: NotificationContent,
    options: CreateNotificationOptions = {},
  ): Promise<Notification[]> {
    const uniqueRecipientIds = [
      ...new Set(recipientIds.filter(Boolean)),
    ];

    if (uniqueRecipientIds.length === 0) {
      return [];
    }

    if (options.dedupeKey && options.dedupeKey.length > 120) {
      throw new BadRequestException(
        'Notification deduplication key cannot exceed 120 characters.',
      );
    }

    const recipients = await this.userRepository.find({
      where: {
        id: In(uniqueRecipientIds),
        status: AccountStatus.ACTIVE,
      },
    });

    if (recipients.length === 0) {
      return [];
    }

    const result = await this.dataSource.transaction(
      async (manager): Promise<NotificationCreationResult> => {
        const notificationRepository =
          manager.getRepository(Notification);

        const deliveryRepository =
          manager.getRepository(NotificationDelivery);

        const notifications: Notification[] = [];
        const newlyCreatedNotifications: Notification[] = [];

        for (const recipient of recipients) {
          const notificationId = randomUUID();

          const notification = notificationRepository.create({
            id: notificationId,
            recipientId: recipient.id,
            type: content.type,
            title: content.title,
            message: content.message,
            entityType: content.entityType ?? null,
            entityId: content.entityId ?? null,
            actionUrl: content.actionUrl ?? null,
            dedupeKey: options.dedupeKey ?? null,
            isRead: false,
            readAt: null,
          });

          let savedNotification: Notification | null = null;
          let isNewNotification = false;

          if (options.dedupeKey) {
            const insertResult = await notificationRepository
              .createQueryBuilder()
              .insert()
              .into(Notification)
              .values(notification)
              .orIgnore()
              .execute();

            const affectedRows = Number(
              (insertResult.raw as { affectedRows?: number })
                ?.affectedRows ?? 0,
            );

            isNewNotification = affectedRows > 0;

            if (isNewNotification) {
              savedNotification =
                await notificationRepository.findOneBy({
                  id: notificationId,
                });
            } else {
              // Return the existing notification for this event.
              savedNotification =
                await notificationRepository.findOne({
                  where: {
                    recipientId: recipient.id,
                    type: content.type,
                    dedupeKey: options.dedupeKey,
                  },
                });
            }
          } else {
            savedNotification =
              await notificationRepository.save(notification);

            isNewNotification = true;
          }

          if (!savedNotification) {
            throw new Error(
              `Could not persist notification for recipient ${recipient.id}.`,
            );
          }

          notifications.push(savedNotification);

          // Do not create additional deliveries for duplicate events.
          if (!isNewNotification) {
            continue;
          }

          newlyCreatedNotifications.push(savedNotification);

          const deliveries: NotificationDelivery[] = [
            deliveryRepository.create({
              notificationId: savedNotification.id,
              channel: NotificationChannel.IN_APP,
              status: NotificationDeliveryStatus.SENT,
              attemptCount: 1,
              sentAt: new Date(),
              lastError: null,
            }),
          ];

          if (options.sendEmail) {
            deliveries.push(
              deliveryRepository.create({
                notificationId: savedNotification.id,
                channel: NotificationChannel.EMAIL,
                status: NotificationDeliveryStatus.PENDING,
                attemptCount: 0,
                sentAt: null,
                lastError: null,
              }),
            );
          }

          await deliveryRepository.save(deliveries);
        }

        return {
          notifications,
          newlyCreatedNotifications,
        };
      },
    );

    // Send emails only for notifications newly created in this operation.
    if (options.sendEmail) {
      const recipientMap = new Map(
        recipients.map((recipient) => [recipient.id, recipient]),
      );

      await Promise.all(
        result.newlyCreatedNotifications.map(async (notification) => {
          const recipient = recipientMap.get(notification.recipientId);

          if (recipient) {
            await this.deliverEmail(notification, recipient);
          }
        }),
      );
    }

    return result.notifications;
  }

  /**
   * Retrieve paginated notifications belonging to one user.
   */
  async findMyNotifications(
    recipientId: string,
    page = 1,
    limit = 20,
  ) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));

    const [notifications, total] =
      await this.notificationRepository.findAndCount({
        where: { recipientId },
        order: { createdAt: 'DESC' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      });

    return {
      data: notifications,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.ceil(total / safeLimit),
      },
    };
  }

  /**
   * Count unread notifications belonging to one user.
   */
  async getUnreadCount(recipientId: string): Promise<number> {
    return this.notificationRepository.count({
      where: {
        recipientId,
        isRead: false,
      },
    });
  }

  /**
   * Mark one notification as read.
   */
  async markAsRead(
    notificationId: string,
    recipientId: string,
  ): Promise<Notification> {
    const notification = await this.notificationRepository.findOne({
      where: {
        id: notificationId,
        recipientId,
      },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found.');
    }

    if (!notification.isRead) {
      notification.isRead = true;
      notification.readAt = new Date();

      await this.notificationRepository.save(notification);
    }

    return notification;
  }

  /**
   * Mark all unread notifications belonging to one user as read.
   */
  async markAllAsRead(
    recipientId: string,
  ): Promise<{ affected: number }> {
    const result = await this.notificationRepository.update(
      {
        recipientId,
        isRead: false,
      },
      {
        isRead: true,
        readAt: new Date(),
      },
    );

    return {
      affected: result.affected ?? 0,
    };
  }

  /**
   * Delete a notification belonging to one user.
   */
  async deleteNotification(
    notificationId: string,
    recipientId: string,
  ): Promise<void> {
    const result = await this.notificationRepository.delete({
      id: notificationId,
      recipientId,
    });

    if (!result.affected) {
      throw new NotFoundException('Notification not found.');
    }
  }

  /**
   * Retry a previously failed email delivery.
   */
  async retryFailedEmailDelivery(
    deliveryId: string,
  ): Promise<void> {
    const delivery = await this.deliveryRepository.findOne({
      where: {
        id: deliveryId,
        channel: NotificationChannel.EMAIL,
        status: NotificationDeliveryStatus.FAILED,
        attemptCount: LessThan(this.maxEmailAttempts),
      },
      relations: {
        notification: {
          recipient: true,
        },
      },
    });

    if (!delivery) {
      throw new NotFoundException(
        'Eligible failed email delivery not found.',
      );
    }

    if (
      delivery.notification.recipient.status !== AccountStatus.ACTIVE
    ) {
      throw new NotFoundException(
        'Active notification recipient not found.',
      );
    }

    await this.deliverEmail(
      delivery.notification,
      delivery.notification.recipient,
      delivery,
    );
  }

  /**
   * Find failed email deliveries and retry them in batches.
   */
  async retryFailedEmailDeliveries(): Promise<number> {
    const failedDeliveries = await this.deliveryRepository.find({
      where: {
        channel: NotificationChannel.EMAIL,
        status: NotificationDeliveryStatus.FAILED,
        attemptCount: LessThan(this.maxEmailAttempts),
      },
      select: {
        id: true,
      },
      order: {
        createdAt: 'ASC',
      },
      take: this.emailRetryBatchSize,
    });

    let processed = 0;

    for (const delivery of failedDeliveries) {
      try {
        await this.retryFailedEmailDelivery(delivery.id);
        processed++;
      } catch (error) {
        this.logger.error(
          `Failed to retry email delivery ${delivery.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    return processed;
  }

  /**
   * Automatically retry failed emails every minute.
   */
  @Cron(CronExpression.EVERY_MINUTE, {
    name: 'emonc-failed-email-retries',
    waitForCompletion: true,
  })
  async handleFailedEmailRetries(): Promise<void> {
    try {
      const processed = await this.retryFailedEmailDeliveries();

      if (processed > 0) {
        this.logger.log(
          `Processed ${processed} failed email deliveries.`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Failed to process email delivery retries: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /**
   * Escape text before inserting it into HTML email content.
   */
  private escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (character) => {
      const entities: Record<string, string> = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      };

      return entities[character];
    });
  }

  /**
   * Build an absolute frontend URL from the configured frontend URL
   * and the notification's stored action URL.
   */
  private buildActionUrl(actionUrl: string): string {
    const frontendUrl =
      this.configService.getOrThrow<string>('FRONTEND_URL');

    const resolvedUrl = new URL(actionUrl, frontendUrl);

    if (
      resolvedUrl.protocol !== 'http:' &&
      resolvedUrl.protocol !== 'https:'
    ) {
      throw new Error('Notification action URL must use HTTP or HTTPS.');
    }

    return resolvedUrl.toString();
  }

  /**
   * Send email and update its delivery record.
   *
   * Delivery failures are recorded without throwing back into
   * the business operation that created the notification.
   */
  private async deliverEmail(
    notification: Notification,
    recipient: User,
    existingDelivery?: NotificationDelivery,
  ): Promise<void> {
    try {
      const delivery =
        existingDelivery ??
        (await this.deliveryRepository.findOne({
          where: {
            notificationId: notification.id,
            channel: NotificationChannel.EMAIL,
          },
        }));

      if (!delivery) {
        this.logger.error(
          `Email delivery record missing for notification ${notification.id}`,
        );
        return;
      }

      delivery.attemptCount += 1;
      delivery.status = NotificationDeliveryStatus.PENDING;
      delivery.lastError = null;

      await this.deliveryRepository.save(delivery);

      try {
        const actionUrl = notification.actionUrl
          ? this.buildActionUrl(notification.actionUrl)
          : undefined;

        const isCohortNotification =
          notification.entityType === 'COHORT';

        const actionLabel = isCohortNotification
          ? 'View my cohort'
          : 'View details';

        const loginInstruction = isCohortNotification
          ? 'Log in to your RMNCAH System account to view your cohort and access your learning activities.'
          : 'Log in to your RMNCAH System account to view the details.';

        const emailText = actionUrl
          ? `${notification.message}\n\n${loginInstruction}\n\n${actionLabel}: ${actionUrl}`
          : notification.message;

        const emailHtml = `
          <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
            <h2>${this.escapeHtml(notification.title)}</h2>

            <p>${this.escapeHtml(notification.message)}</p>

            ${
              actionUrl
                ? `
                  <p>${this.escapeHtml(loginInstruction)}</p>

                  <p style="margin: 24px 0;">
                    <a
                      href="${this.escapeHtml(actionUrl)}"
                      style="
                        display: inline-block;
                        padding: 12px 20px;
                        background-color: #1769aa;
                        color: #ffffff;
                        text-decoration: none;
                        border-radius: 5px;
                        font-weight: bold;
                      "
                    >
                      ${actionLabel}
                    </a>
                  </p>

                  <p>
                    If the button does not work, copy and paste this link into your browser:
                    <br />
                    <a href="${this.escapeHtml(actionUrl)}">
                      ${this.escapeHtml(actionUrl)}
                    </a>
                  </p>
                `
                : ''
            }
          </div>
        `;

        await this.emailService.sendEmail({
          to: recipient.email,
          subject: notification.title,
          text: emailText,
          html: emailHtml,
        });

        delivery.status = NotificationDeliveryStatus.SENT;
        delivery.sentAt = new Date();
        delivery.lastError = null;
      } catch (error) {
        delivery.status = NotificationDeliveryStatus.FAILED;
        delivery.sentAt = null;
        delivery.lastError =
          error instanceof Error ? error.message : String(error);

        this.logger.error(
          `Email delivery failed for notification ${notification.id}: ${delivery.lastError}`,
        );
      }

      await this.deliveryRepository.save(delivery);
    } catch (error) {
      this.logger.error(
        `Could not process email delivery for notification ${notification.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
