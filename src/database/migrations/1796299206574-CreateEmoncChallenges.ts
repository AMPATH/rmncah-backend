
import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateEmoncChallenges1796299206574
  implements MigrationInterface
{
  name = 'CreateEmoncChallenges1796299206574';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`emoncChallenges\` (
        \`id\` varchar(36) NOT NULL,

        \`reportedById\` varchar(36) NOT NULL,
        \`facilityId\` varchar(36) NOT NULL,
        \`cohortId\` varchar(36) NULL,
        \`trainingModuleId\` varchar(36) NULL,
        \`feedbackId\` varchar(36) NULL,

        \`category\` enum(
          'TRAINING',
          'MENTORSHIP',
          'LEARNING_MATERIALS',
          'FACILITY',
          'EQUIPMENT',
          'ORGANIZATION',
          'TECHNICAL',
          'OTHER'
        ) NOT NULL,

        \`title\` varchar(200) NOT NULL,
        \`description\` text NOT NULL,

        \`priority\` enum(
          'LOW',
          'MEDIUM',
          'HIGH',
          'CRITICAL'
        ) NOT NULL DEFAULT 'MEDIUM',

        \`status\` enum(
          'REPORTED',
          'UNDER_REVIEW',
          'ACKNOWLEDGED',
          'IN_PROGRESS',
          'RESOLVED',
          'CLOSED',
          'REJECTED'
        ) NOT NULL DEFAULT 'REPORTED',

        \`reviewedById\` varchar(36) NULL,
        \`reviewedAt\` datetime NULL,
        \`reviewNotes\` text NULL,

        \`resolutionSummary\` text NULL,
        \`resolvedAt\` datetime NULL,

        \`createdAt\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updatedAt\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
          ON UPDATE CURRENT_TIMESTAMP,

        PRIMARY KEY (\`id\`),

        INDEX \`IDX_emonc_challenges_reporter_status\`
          (\`reportedById\`, \`status\`),

        INDEX \`IDX_emonc_challenges_facility_status\`
          (\`facilityId\`, \`status\`),

        INDEX \`IDX_emonc_challenges_cohort\`
          (\`cohortId\`),

        INDEX \`IDX_emonc_challenges_feedback\`
          (\`feedbackId\`),

        CONSTRAINT \`FK_emonc_challenges_reporter\`
          FOREIGN KEY (\`reportedById\`)
          REFERENCES \`users\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE CASCADE,

        CONSTRAINT \`FK_emonc_challenges_facility\`
          FOREIGN KEY (\`facilityId\`)
          REFERENCES \`facilities\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE CASCADE,

        CONSTRAINT \`FK_emonc_challenges_cohort\`
          FOREIGN KEY (\`cohortId\`)
          REFERENCES \`cohorts\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE CASCADE,

        CONSTRAINT \`FK_emonc_challenges_module\`
          FOREIGN KEY (\`trainingModuleId\`)
          REFERENCES \`training_modules\` (\`id\`)
          ON DELETE SET NULL ON UPDATE CASCADE,

        CONSTRAINT \`FK_emonc_challenges_feedback\`
          FOREIGN KEY (\`feedbackId\`)
          REFERENCES \`emoncFeedback\` (\`id\`)
          ON DELETE SET NULL ON UPDATE CASCADE,

        CONSTRAINT \`FK_emonc_challenges_reviewer\`
          FOREIGN KEY (\`reviewedById\`)
          REFERENCES \`users\` (\`id\`)
          ON DELETE SET NULL ON UPDATE CASCADE

      ) ENGINE=InnoDB
        DEFAULT CHARSET=utf8mb4
        COLLATE=utf8mb4_unicode_ci;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS \`emoncChallenges\`;
    `);
  }
}
