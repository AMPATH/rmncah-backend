
import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTransferNotificationTypes1797040000000
  implements MigrationInterface
{
  name = 'AddTransferNotificationTypes1797040000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE emoncnotifications
      MODIFY COLUMN type enum(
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
        'SITE_ASSESSMENT_REVIEWED',
        'TRANSFER_REQUEST_SUBMITTED',
        'TRANSFER_REQUEST_REVIEWED',
        'MENTEE_TRANSFERRED'
      ) NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM emoncnotifications
      WHERE type IN (
        'TRANSFER_REQUEST_SUBMITTED',
        'TRANSFER_REQUEST_REVIEWED',
        'MENTEE_TRANSFERRED'
      )
    `);

    await queryRunner.query(`
      ALTER TABLE emoncnotifications
      MODIFY COLUMN type enum(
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
      ) NOT NULL
    `);
  }
}
