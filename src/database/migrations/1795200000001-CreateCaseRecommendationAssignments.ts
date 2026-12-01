import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCaseRecommendationAssignments1795200000001
  implements MigrationInterface
{
  name = 'CreateCaseRecommendationAssignments1795200000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`caseRecommendationAssignments\` (
        \`id\` varchar(36) NOT NULL,
        \`recommendationId\` varchar(36) NOT NULL,
        \`classification\` enum('IMMEDIATE','INTERMEDIATE','LONG_TERM') NOT NULL,
        \`targetLevel\` enum('COUNTY','SUB_COUNTY','FACILITY','COMMUNITY') NOT NULL,
        \`countyId\` varchar(36) NULL,
        \`subCountyId\` varchar(36) NULL,
        \`facilityId\` varchar(36) NULL,
        \`communityUnitId\` varchar(36) NULL,
        \`responsibleUserId\` varchar(36) NOT NULL,
        \`assignedBy\` varchar(36) NOT NULL,
        \`dueDate\` date NOT NULL,
        \`instructions\` text NULL,
        \`declineReason\` text NULL,
        \`reassignmentReason\` text NULL,
        \`status\` enum('PENDING_ACCEPTANCE','ACTIVE','DECLINED','SUPERSEDED','CANCELLED') NOT NULL DEFAULT 'PENDING_ACCEPTANCE',
        \`previousAssignmentId\` varchar(36) NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`UQ_caseRecommendationAssignments_previousAssignmentId\` (\`previousAssignmentId\`),
        INDEX \`IDX_caseRecommendationAssignments_responsibleUserId\` (\`responsibleUserId\`),
        INDEX \`IDX_caseRecommendationAssignments_status\` (\`status\`),
        INDEX \`IDX_caseRecommendationAssignments_recommendationId\` (\`recommendationId\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Intentionally non-destructive: this migration may adopt a pre-existing
    // table whose data must not be dropped during rollback.
  }
}
