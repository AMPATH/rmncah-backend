
import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateEmoncNotifications1796970000000
  implements MigrationInterface
{
  name = 'CreateEmoncNotifications1796970000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE emoncNotifications (
        id varchar(36) NOT NULL,
        recipientId varchar(36) NOT NULL,
        type enum(
          'INVITATION_ACCEPTED',
          'MENTEE_ADDED_TO_COHORT',
          'MENTOR_ASSIGNED_TO_COHORT',
          'MODULE_ASSIGNED_TO_COHORT',
          'MODULE_COMPLETED',
          'FEEDBACK_SUBMITTED',
          'FEEDBACK_REVIEWED',
          'SUPPORT_REQUEST_SUBMITTED',
          'SUPPORT_REQUEST_RESOLVED',
          'SITE_ASSESSMENT_SUBMITTED',
          'SITE_ASSESSMENT_REVIEWED'
        ) NOT NULL,
        title varchar(255) NOT NULL,
        message text NOT NULL,
        entityType varchar(100) NULL,
        entityId varchar(36) NULL,
        actionUrl varchar(500) NULL,
        dedupeKey varchar(120) NULL,
        isRead tinyint NOT NULL DEFAULT 0,
        readAt datetime NULL,
        createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY UQ_emonc_notifications_recipient_type_dedupe
          (recipientId, type, dedupeKey),
        KEY IDX_emonc_notifications_recipient_created
          (recipientId, createdAt),
        KEY IDX_emonc_notifications_recipient_read
          (recipientId, isRead),
        CONSTRAINT FK_emonc_notifications_recipient
          FOREIGN KEY (recipientId) REFERENCES users(id)
          ON DELETE CASCADE ON UPDATE NO ACTION
      ) ENGINE=InnoDB
        DEFAULT CHARACTER SET utf8mb4
        COLLATE utf8mb4_unicode_ci
    `);

    await queryRunner.query(`
      CREATE TABLE emoncNotificationDeliveries (
        id varchar(36) NOT NULL,
        notificationId varchar(36) NOT NULL,
        channel enum('IN_APP', 'EMAIL') NOT NULL,
        status enum('PENDING', 'SENT', 'FAILED')
          NOT NULL DEFAULT 'PENDING',
        attemptCount int NOT NULL DEFAULT 0,
        sentAt datetime NULL,
        lastError text NULL,
        createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updatedAt datetime NOT NULL
          DEFAULT CURRENT_TIMESTAMP
          ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY UQ_emonc_notification_deliveries_notification_channel
          (notificationId, channel),
        KEY IDX_emonc_notification_deliveries_status_created
          (status, createdAt),
        CONSTRAINT FK_emonc_notification_deliveries_notification
          FOREIGN KEY (notificationId)
          REFERENCES emoncNotifications(id)
          ON DELETE CASCADE ON UPDATE NO ACTION
      ) ENGINE=InnoDB
        DEFAULT CHARACTER SET utf8mb4
        COLLATE utf8mb4_unicode_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE emoncNotificationDeliveries');
    await queryRunner.query('DROP TABLE emoncNotifications');
  }
}
