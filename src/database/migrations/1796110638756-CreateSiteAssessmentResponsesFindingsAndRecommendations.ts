
import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSiteAssessmentResponsesFindingsAndRecommendations1796110638756
  implements MigrationInterface
{
  name =
    'CreateSiteAssessmentResponsesFindingsAndRecommendations1796110638756';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Findings
    await queryRunner.query(`
      CREATE TABLE \`assessmentFindings\` (
        \`id\` varchar(36) NOT NULL,
        \`facilityAssessmentId\` varchar(36) NOT NULL,
        \`sectionId\` varchar(36) NULL,
        \`questionId\` varchar(36) NULL,
        \`title\` varchar(255) NOT NULL,
        \`description\` text NOT NULL,
        \`source\` enum('AUTOMATIC', 'MANUAL') NOT NULL DEFAULT 'MANUAL',
        \`status\` enum('OPEN', 'ADDRESSED') NOT NULL DEFAULT 'OPEN',
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
          ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX \`IDX_5b12f7b23ef0030702d24e7daa\` (\`facilityAssessmentId\`),
        INDEX \`IDX_82184479d995d96aecd573c2dd\` (\`sectionId\`),
        INDEX \`IDX_ef98722e698fd44ec8284d2bc7\` (\`questionId\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    // 2. Responses
    await queryRunner.query(`
      CREATE TABLE \`assessmentResponses\` (
        \`id\` varchar(36) NOT NULL,
        \`facilityAssessmentId\` varchar(36) NOT NULL,
        \`questionId\` varchar(36) NOT NULL,
        \`answer\` json NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
          ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`IDX_2f8f584a72c68a39e7e6b690d5\`
          (\`facilityAssessmentId\`, \`questionId\`),
        INDEX \`IDX_c1012a6def6c0aac9aa115284b\` (\`questionId\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    // 3. Recommendations
    await queryRunner.query(`
      CREATE TABLE \`assessmentRecommendations\` (
        \`id\` varchar(36) NOT NULL,
        \`findingId\` varchar(36) NOT NULL,
        \`title\` varchar(255) NOT NULL,
        \`description\` text NOT NULL,
        \`priority\` enum('LOW', 'MEDIUM', 'HIGH') NOT NULL DEFAULT 'MEDIUM',
        \`status\` enum('PENDING', 'IN_PROGRESS', 'COMPLETED')
          NOT NULL DEFAULT 'PENDING',
        \`targetDate\` date NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
          ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX \`IDX_487a00f5dbac153c6069cc40ae\` (\`findingId\`),
        INDEX \`IDX_f3e5574a2c8e147d46390ab870\` (\`status\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    // Foreign keys for findings
    await queryRunner.query(`
      ALTER TABLE \`assessmentFindings\`
      ADD CONSTRAINT \`FK_5b12f7b23ef0030702d24e7daa9\`
      FOREIGN KEY (\`facilityAssessmentId\`)
      REFERENCES \`facilityAssessments\`(\`id\`)
      ON DELETE CASCADE ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`assessmentFindings\`
      ADD CONSTRAINT \`FK_82184479d995d96aecd573c2dd6\`
      FOREIGN KEY (\`sectionId\`)
      REFERENCES \`assessmentSections\`(\`id\`)
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`assessmentFindings\`
      ADD CONSTRAINT \`FK_ef98722e698fd44ec8284d2bc74\`
      FOREIGN KEY (\`questionId\`)
      REFERENCES \`assessmentQuestions\`(\`id\`)
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    // Foreign keys for responses
    await queryRunner.query(`
      ALTER TABLE \`assessmentResponses\`
      ADD CONSTRAINT \`FK_dd93b0178d85036368ac38d598a\`
      FOREIGN KEY (\`facilityAssessmentId\`)
      REFERENCES \`facilityAssessments\`(\`id\`)
      ON DELETE CASCADE ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`assessmentResponses\`
      ADD CONSTRAINT \`FK_c1012a6def6c0aac9aa115284b5\`
      FOREIGN KEY (\`questionId\`)
      REFERENCES \`assessmentQuestions\`(\`id\`)
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    // Foreign key for recommendations
    await queryRunner.query(`
      ALTER TABLE \`assessmentRecommendations\`
      ADD CONSTRAINT \`FK_487a00f5dbac153c6069cc40aeb\`
      FOREIGN KEY (\`findingId\`)
      REFERENCES \`assessmentFindings\`(\`id\`)
      ON DELETE CASCADE ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop child table first, then its parent tables.
    await queryRunner.query(
      'DROP TABLE `assessmentRecommendations`',
    );

    await queryRunner.query(
      'DROP TABLE `assessmentResponses`',
    );

    await queryRunner.query(
      'DROP TABLE `assessmentFindings`',
    );
  }
}
