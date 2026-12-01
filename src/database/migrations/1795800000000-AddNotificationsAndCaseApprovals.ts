import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddNotificationsAndCaseApprovals1795800000000
  implements MigrationInterface
{
  name = 'AddNotificationsAndCaseApprovals1795800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`notifications\` (
        \`id\` varchar(36) NOT NULL,
        \`recipientUserId\` varchar(36) NOT NULL,
        \`event\` varchar(60) NOT NULL,
        \`title\` varchar(255) NOT NULL,
        \`message\` text NOT NULL,
        \`resourceType\` varchar(40) NULL,
        \`resourceId\` varchar(36) NULL,
        \`actionPath\` varchar(255) NULL,
        \`dedupeKey\` varchar(120) NULL,
        \`isRead\` tinyint NOT NULL DEFAULT 0,
        \`readAt\` datetime NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        INDEX \`IDX_notifications_recipient_read_created\` (\`recipientUserId\`, \`isRead\`, \`createdAt\`),
        UNIQUE INDEX \`UQ_notifications_recipient_event_dedupe\` (\`recipientUserId\`, \`event\`, \`dedupeKey\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`notificationDeliveries\` (
        \`id\` varchar(36) NOT NULL,
        \`notificationId\` varchar(36) NOT NULL,
        \`channel\` varchar(20) NOT NULL DEFAULT 'EMAIL',
        \`recipientEmail\` varchar(255) NOT NULL,
        \`status\` enum ('PENDING', 'PROCESSING', 'SENT', 'FAILED') NOT NULL DEFAULT 'PENDING',
        \`attemptCount\` int NOT NULL DEFAULT 0,
        \`claimToken\` varchar(36) NULL,
        \`claimExpiresAt\` datetime NULL,
        \`sentAt\` datetime NULL,
        \`errorMessage\` text NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX \`IDX_notificationDeliveries_status\` (\`status\`),
        INDEX \`IDX_notificationDeliveries_notificationId\` (\`notificationId\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`caseApprovals\` (
        \`id\` varchar(36) NOT NULL,
        \`caseId\` varchar(36) NOT NULL,
        \`decision\` enum ('APPROVED') NOT NULL,
        \`decidedBy\` varchar(36) NOT NULL,
        \`remarks\` text NULL,
        \`decidedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        INDEX \`IDX_caseApprovals_caseId\` (\`caseId\`),
        INDEX \`IDX_caseApprovals_decidedBy\` (\`decidedBy\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      ALTER TABLE \`notifications\`
      ADD CONSTRAINT \`FK_notifications_recipient\`
      FOREIGN KEY (\`recipientUserId\`) REFERENCES \`users\`(\`id\`)
      ON DELETE CASCADE ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`notificationDeliveries\`
      ADD CONSTRAINT \`FK_notificationDeliveries_notification\`
      FOREIGN KEY (\`notificationId\`) REFERENCES \`notifications\`(\`id\`)
      ON DELETE CASCADE ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseApprovals\`
      ADD CONSTRAINT \`FK_caseApprovals_case\`
      FOREIGN KEY (\`caseId\`) REFERENCES \`cases\`(\`id\`)
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseApprovals\`
      ADD CONSTRAINT \`FK_caseApprovals_decidedBy\`
      FOREIGN KEY (\`decidedBy\`) REFERENCES \`users\`(\`id\`)
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE \`caseApprovals\` DROP FOREIGN KEY \`FK_caseApprovals_decidedBy\`',
    );
    await queryRunner.query(
      'ALTER TABLE \`caseApprovals\` DROP FOREIGN KEY \`FK_caseApprovals_case\`',
    );
    await queryRunner.query(
      'ALTER TABLE \`notificationDeliveries\` DROP FOREIGN KEY \`FK_notificationDeliveries_notification\`',
    );
    await queryRunner.query(
      'ALTER TABLE \`notifications\` DROP FOREIGN KEY \`FK_notifications_recipient\`',
    );
    await queryRunner.query('DROP TABLE \`caseApprovals\`');
    await queryRunner.query('DROP TABLE \`notificationDeliveries\`');
    await queryRunner.query('DROP TABLE \`notifications\`');
  }
}
