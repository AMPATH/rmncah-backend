import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationsService } from './notifications.service.js';

import { Notification } from './entities/notification.entity.js';
import { NotificationDelivery } from './entities/notification-delivery.entity.js';
import { User } from '../../shared/users/entities/user.entity.js';

import { NotificationType } from './enums/notification-type.enum.js';
import { NotificationChannel } from './enums/notification-channel.enum.js';
import { NotificationDeliveryStatus } from './enums/notification-delivery-status.enum.js';
import { AccountStatus } from '../../shared/users/enum/users.enum.js';

describe('NotificationsService - email delivery', () => {
  let service: NotificationsService;

  let dataSource: any;
  let notificationRepository: any;
  let deliveryRepository: any;
  let userRepository: any;
  let transactionNotificationRepository: any;
  let transactionDeliveryRepository: any;
  let emailService: any;
  let configService: any;

  let recipient: any;
  let notification: any;
  let emailDelivery: any;

  const createInsertQueryBuilder = (execute: any) => {
    const builder: any = {};

    for (const method of ['insert', 'into', 'values', 'orIgnore']) {
      builder[method] = vi.fn(() => builder);
    }

    builder.execute = execute;

    return builder;
  };

  beforeEach(() => {
    vi.clearAllMocks();

    recipient = {
      id: 'mentee-1',
      firstName: 'Test',
      lastName: 'Mentee',
      email: 'mentee@example.com',
      status: AccountStatus.ACTIVE,
    };

    notification = {
      id: 'notification-1',
      recipientId: recipient.id,
      type: NotificationType.MENTEE_ADDED_TO_COHORT,
      title: 'You have been added to a cohort',
      message:
        'Hello Test Mentee, you have been added to the cohort "Test cohort".',
      entityType: 'COHORT',
      entityId: 'cohort-1',
      actionUrl: '/emonc/mentee/cohorts',
      dedupeKey: 'cohort-mentee-added:membership-1',
      isRead: false,
      readAt: null,
    };

    emailDelivery = {
      id: 'delivery-1',
      notificationId: notification.id,
      channel: NotificationChannel.EMAIL,
      status: NotificationDeliveryStatus.PENDING,
      attemptCount: 0,
      sentAt: null,
      lastError: null,
    };

    transactionNotificationRepository = {
      create: vi.fn((value: any) => value),
      save: vi.fn(async (value: any) => value),
      findOneBy: vi.fn().mockResolvedValue(notification),
      findOne: vi.fn().mockResolvedValue(notification),
     createQueryBuilder: vi.fn(() =>
  createInsertQueryBuilder(async () => ({
    raw: { affectedRows: 1 },
  })),
),
    };

    transactionDeliveryRepository = {
      create: vi.fn((value: any) => value),
      save: vi.fn(async (value: any) => value),
    };

    notificationRepository = {
      findOne: vi.fn(),
      findAndCount: vi.fn(),
      count: vi.fn(),
      save: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    };

    deliveryRepository = {
      findOne: vi.fn().mockResolvedValue(emailDelivery),
      find: vi.fn(),
      save: vi.fn(async (value: any) => value),
    };

    userRepository = {
      find: vi.fn().mockResolvedValue([recipient]),
    };

const repositories = new Map<unknown, any>([
  [Notification, transactionNotificationRepository],
  [NotificationDelivery, transactionDeliveryRepository],
]);

    dataSource = {
      transaction: vi.fn(async (callback: any) => {
        const manager = {
          getRepository: vi.fn((entity: unknown) =>
            repositories.get(entity),
          ),
        };

        return callback(manager);
      }),
    };

    emailService = {
      sendEmail: vi.fn().mockResolvedValue(undefined),
    };

    configService = {
      getOrThrow: vi.fn().mockReturnValue(
        'http://localhost:5173',
      ),
    };

    service = new NotificationsService(
      dataSource,
      notificationRepository,
      deliveryRepository,
      userRepository,
      emailService,
      configService,
    );
  });

  const createCohortNotification = () =>
    service.createNotification(
      {
        recipientId: recipient.id,
        type: NotificationType.MENTEE_ADDED_TO_COHORT,
        title: notification.title,
        message: notification.message,
        entityType: 'COHORT',
        entityId: 'cohort-1',
        actionUrl: '/emonc/mentee/cohorts',
      } as any,
      {
        sendEmail: true,
        dedupeKey: 'cohort-mentee-added:membership-1',
      },
    );

  it('sends a cohort email with the configured frontend URL and CTA', async () => {
    await createCohortNotification();

    expect(emailService.sendEmail).toHaveBeenCalledTimes(1);

    const email = emailService.sendEmail.mock.calls[0][0];

    expect(email.to).toBe('mentee@example.com');
    expect(email.subject).toBe(
      'You have been added to a cohort',
    );

    expect(email.text).toContain(
      'Hello Test Mentee, you have been added to the cohort "Test cohort".',
    );

    expect(email.text).toContain('View my cohort');

    expect(email.text).toContain(
      'http://localhost:5173/emonc/mentee/cohorts',
    );

    expect(email.html).toContain('View my cohort');

    expect(email.html).toContain(
      'href="http://localhost:5173/emonc/mentee/cohorts"',
    );

    expect(email.html).toContain(
      'copy and paste this link into your browser',
    );

    expect(emailDelivery.status).toBe(
      NotificationDeliveryStatus.SENT,
    );

    expect(emailDelivery.attemptCount).toBe(1);
    expect(emailDelivery.sentAt).toBeInstanceOf(Date);
    expect(emailDelivery.lastError).toBeNull();
  });

  it('records an email failure without rejecting notification creation', async () => {
    emailService.sendEmail.mockRejectedValue(
      new Error('SMTP connection failed'),
    );

    const result = await createCohortNotification();

    expect(result).toBe(notification);

    expect(emailDelivery.status).toBe(
      NotificationDeliveryStatus.FAILED,
    );

    expect(emailDelivery.sentAt).toBeNull();
    expect(emailDelivery.lastError).toBe(
      'SMTP connection failed',
    );

    expect(emailDelivery.attemptCount).toBe(1);
  });

  it('records a failed delivery when FRONTEND_URL is unavailable', async () => {
    configService.getOrThrow.mockImplementation(() => {
      throw new Error('FRONTEND_URL is not configured');
    });

    await createCohortNotification();

    expect(emailService.sendEmail).not.toHaveBeenCalled();

    expect(emailDelivery.status).toBe(
      NotificationDeliveryStatus.FAILED,
    );

    expect(emailDelivery.lastError).toContain(
      'FRONTEND_URL is not configured',
    );

    expect(emailDelivery.attemptCount).toBe(1);
  });

  it('does not send another email when the notification is a duplicate', async () => {
    let insertCount = 0;

    transactionNotificationRepository.createQueryBuilder.mockImplementation(
      () =>
        createInsertQueryBuilder(
          vi.fn().mockImplementation(async () => {
            insertCount++;

            return {
              raw: {
                affectedRows: insertCount === 1 ? 1 : 0,
              },
            };
          }),
        ),
    );

    await createCohortNotification();
    await createCohortNotification();

    expect(insertCount).toBe(2);

    expect(
      transactionDeliveryRepository.save,
    ).toHaveBeenCalledTimes(1);

    expect(emailService.sendEmail).toHaveBeenCalledTimes(1);
  });
});
