import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDraftCaseSubmissionStatus1795900000000
  implements MigrationInterface
{
  name = 'AddDraftCaseSubmissionStatus1795900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`cases\`
      MODIFY \`status\` enum(
        'DRAFT',
        'NOTIFIED',
        'UNDER_REVIEW',
        'REVIEW_COMPLETED',
        'RESPONSE_IN_PROGRESS',
        'REOPENED',
        'CLOSED',
        'VOIDED'
      ) NOT NULL DEFAULT 'DRAFT'
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseStatusHistory\`
      MODIFY \`fromStatus\` enum(
        'DRAFT',
        'NOTIFIED',
        'UNDER_REVIEW',
        'REVIEW_COMPLETED',
        'RESPONSE_IN_PROGRESS',
        'REOPENED',
        'CLOSED',
        'VOIDED'
      ) NULL
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseStatusHistory\`
      MODIFY \`toStatus\` enum(
        'DRAFT',
        'NOTIFIED',
        'UNDER_REVIEW',
        'REVIEW_COMPLETED',
        'RESPONSE_IN_PROGRESS',
        'REOPENED',
        'CLOSED',
        'VOIDED'
      ) NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE \`cases\`
      SET \`status\` = 'NOTIFIED'
      WHERE \`status\` = 'DRAFT'
    `);

    await queryRunner.query(`
      UPDATE \`caseStatusHistory\`
      SET \`fromStatus\` = 'NOTIFIED'
      WHERE \`fromStatus\` = 'DRAFT'
    `);

    await queryRunner.query(`
      UPDATE \`caseStatusHistory\`
      SET \`toStatus\` = 'NOTIFIED'
      WHERE \`toStatus\` = 'DRAFT'
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseStatusHistory\`
      MODIFY \`toStatus\` enum(
        'NOTIFIED',
        'UNDER_REVIEW',
        'REVIEW_COMPLETED',
        'RESPONSE_IN_PROGRESS',
        'REOPENED',
        'CLOSED',
        'VOIDED'
      ) NOT NULL
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseStatusHistory\`
      MODIFY \`fromStatus\` enum(
        'NOTIFIED',
        'UNDER_REVIEW',
        'REVIEW_COMPLETED',
        'RESPONSE_IN_PROGRESS',
        'REOPENED',
        'CLOSED',
        'VOIDED'
      ) NULL
    `);

    await queryRunner.query(`
      ALTER TABLE \`cases\`
      MODIFY \`status\` enum(
        'NOTIFIED',
        'UNDER_REVIEW',
        'REVIEW_COMPLETED',
        'RESPONSE_IN_PROGRESS',
        'REOPENED',
        'CLOSED',
        'VOIDED'
      ) NOT NULL DEFAULT 'NOTIFIED'
    `);
  }
}
