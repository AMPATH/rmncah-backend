import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCaseRecommendations1795200000000
  implements MigrationInterface
{
  name = 'CreateCaseRecommendations1795200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`caseRecommendations\` (
        \`id\` varchar(36) NOT NULL,
        \`caseId\` varchar(36) NOT NULL,
        \`caseContributingFactorId\` varchar(36) NOT NULL,
        \`recommendation\` text NOT NULL,
        \`approvedRecommendation\` text NULL,
        \`source\` enum('REPORTER','CHAIR') NOT NULL DEFAULT 'REPORTER',
        \`reviewStatus\` enum('PENDING','CONFIRMED','EDITED','REMOVED') NOT NULL DEFAULT 'PENDING',
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX \`IDX_caseRecommendations_caseId\` (\`caseId\`),
        INDEX \`IDX_caseRecommendations_caseContributingFactorId\` (\`caseContributingFactorId\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Intentionally non-destructive: this migration may adopt a pre-existing
    // table whose data must not be dropped during rollback.
  }
}
