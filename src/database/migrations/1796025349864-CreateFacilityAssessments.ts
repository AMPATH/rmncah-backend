
import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateFacilityAssessments1796025349864
  implements MigrationInterface
{
  name = 'CreateFacilityAssessments1796025349864';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`facilityAssessments\` (
        \`id\` varchar(36) NOT NULL,
        \`facilityId\` varchar(36) NOT NULL,
        \`templateId\` varchar(36) NOT NULL,
        \`status\` enum ('DRAFT', 'SUBMITTED', 'COMPLETED')
          NOT NULL DEFAULT 'DRAFT',
        \`overallScore\` decimal(5,2) NULL,
        \`startedAt\` datetime NULL,
        \`submittedAt\` datetime NULL,
        \`completedAt\` datetime NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
          ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX \`IDX_68954fae9c07262621710a6249\` (\`templateId\`),
        INDEX \`IDX_61b7ab23984ebc743f6c47c5b7\` (\`facilityId\`, \`createdAt\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      ALTER TABLE \`facilityAssessments\`
      ADD CONSTRAINT \`FK_facilityAssessments_facilityId\`
      FOREIGN KEY (\`facilityId\`)
      REFERENCES \`facilities\`(\`id\`)
      ON DELETE RESTRICT
      ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`facilityAssessments\`
      ADD CONSTRAINT \`FK_facilityAssessments_templateId\`
      FOREIGN KEY (\`templateId\`)
      REFERENCES \`assessmentTemplates\`(\`id\`)
      ON DELETE RESTRICT
      ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE \`facilityAssessments\`
    `);
  }
}
