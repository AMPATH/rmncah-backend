
import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateFeedback1796289085237
  implements MigrationInterface
{
  name = 'CreateFeedback1796289085237';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`emoncFeedback\` (
        \`id\` varchar(36) NOT NULL,
        \`submittedById\` varchar(36) NOT NULL,
        \`category\` enum(
          'TRAINING',
          'MENTORSHIP',
          'LEARNING_MATERIALS',
          'FACILITY',
          'ORGANIZATION',
          'GENERAL'
        ) NOT NULL,
        \`subject\` varchar(200) NOT NULL,
        \`description\` text NOT NULL,
        \`status\` enum(
          'SUBMITTED',
          'UNDER_REVIEW',
          'RESPONDED',
          'CLOSED'
        ) NOT NULL DEFAULT 'SUBMITTED',
        \`cohortId\` varchar(36) NOT NULL,
        \`trainingModuleId\` varchar(36) NOT NULL,
        \`reviewedById\` varchar(36) NULL,
        \`reviewedAt\` datetime NULL,
        \`response\` text NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL
          DEFAULT CURRENT_TIMESTAMP(6)
          ON UPDATE CURRENT_TIMESTAMP(6),

        INDEX \`IDX_emonc_feedback_module\` (\`trainingModuleId\`),
        INDEX \`IDX_emonc_feedback_cohort\` (\`cohortId\`),
        INDEX \`IDX_emonc_feedback_submitter_status\`
          (\`submittedById\`, \`status\`),

        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      ALTER TABLE \`emoncFeedback\`
      ADD CONSTRAINT \`FK_4ab155b332f2a690d7e0ac34f3c\`
      FOREIGN KEY (\`submittedById\`)
      REFERENCES \`users\`(\`id\`)
      ON DELETE RESTRICT
      ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`emoncFeedback\`
      ADD CONSTRAINT \`FK_76d25ae2451914885c087a01091\`
      FOREIGN KEY (\`cohortId\`)
      REFERENCES \`cohorts\`(\`id\`)
      ON DELETE RESTRICT
      ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`emoncFeedback\`
      ADD CONSTRAINT \`FK_adff890a69baa38328b19261925\`
      FOREIGN KEY (\`trainingModuleId\`)
      REFERENCES \`training_modules\`(\`id\`)
      ON DELETE RESTRICT
      ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`emoncFeedback\`
      ADD CONSTRAINT \`FK_c3b58692bac9e318d31c0e9be33\`
      FOREIGN KEY (\`reviewedById\`)
      REFERENCES \`users\`(\`id\`)
      ON DELETE SET NULL
      ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`emoncFeedback\`
      DROP FOREIGN KEY \`FK_c3b58692bac9e318d31c0e9be33\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`emoncFeedback\`
      DROP FOREIGN KEY \`FK_adff890a69baa38328b19261925\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`emoncFeedback\`
      DROP FOREIGN KEY \`FK_76d25ae2451914885c087a01091\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`emoncFeedback\`
      DROP FOREIGN KEY \`FK_4ab155b332f2a690d7e0ac34f3c\`
    `);

    await queryRunner.query(`
      DROP TABLE \`emoncFeedback\`
    `);
  }
}