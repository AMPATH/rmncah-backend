import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCaseReviewChanges1795400000000
  implements MigrationInterface
{
  name = 'CreateCaseReviewChanges1795400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const tableExists = await queryRunner.hasTable('caseReviewChanges');

    if (tableExists) {
      return;
    }

    await queryRunner.query(`
      CREATE TABLE \`caseReviewChanges\` (
        \`id\` varchar(36) NOT NULL,
        \`caseReviewId\` varchar(36) NOT NULL,
        \`itemType\` enum(
          'CAUSE',
          'CONTRIBUTING_FACTOR',
          'RECOMMENDATION'
        ) NOT NULL,
        \`itemId\` varchar(36) NULL,
        \`action\` enum(
          'CHANGED',
          'ADDED',
          'REMOVED'
        ) NOT NULL,
        \`previousValue\` json NULL,
        \`newValue\` json NULL,
        \`changedBy\` varchar(36) NOT NULL,
        \`remarks\` text NULL,
        \`changedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`),
        INDEX \`IDX_caseReviewChanges_changedBy\` (\`changedBy\`),
        INDEX \`IDX_caseReviewChanges_item\` (\`itemType\`, \`itemId\`),
        INDEX \`IDX_caseReviewChanges_reviewId\` (\`caseReviewId\`)
      ) ENGINE=InnoDB
        DEFAULT CHARSET=utf8mb4
        COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Intentionally retain this audit table during rollback.
    // It may have existed before this migration was introduced.
  }
}
