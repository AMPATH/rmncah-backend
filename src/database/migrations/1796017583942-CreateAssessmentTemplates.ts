
import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAssessmentTemplates1796017583942
  implements MigrationInterface
{
  name = 'CreateAssessmentTemplates1796017583942';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Assessment templates
    await queryRunner.query(`
      CREATE TABLE \`assessmentTemplates\` (
        \`id\` varchar(36) NOT NULL,
        \`code\` varchar(100) NOT NULL,
        \`name\` varchar(200) NOT NULL,
        \`version\` varchar(20) NOT NULL,
        \`description\` text NULL,
        \`isActive\` tinyint NOT NULL DEFAULT 1,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
          ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`IDX_assessmentTemplates_code_version\`
          (\`code\`, \`version\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    // 2. Assessment sections
    await queryRunner.query(`
      CREATE TABLE \`assessmentSections\` (
        \`id\` varchar(36) NOT NULL,
        \`templateId\` varchar(36) NOT NULL,
        \`code\` varchar(100) NOT NULL,
        \`title\` varchar(200) NOT NULL,
        \`description\` text NULL,
        \`order\` int NOT NULL,
        \`isRequired\` tinyint NOT NULL DEFAULT 1,
        \`isActive\` tinyint NOT NULL DEFAULT 1,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
          ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`IDX_assessmentSections_templateId_code\`
          (\`templateId\`, \`code\`),
        INDEX \`IDX_assessmentSections_templateId_order\`
          (\`templateId\`, \`order\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_assessmentSections_templateId\`
          FOREIGN KEY (\`templateId\`)
          REFERENCES \`assessmentTemplates\` (\`id\`)
          ON DELETE RESTRICT
          ON UPDATE NO ACTION
      ) ENGINE=InnoDB
    `);

    // 3. Assessment questions
    await queryRunner.query(`
      CREATE TABLE \`assessmentQuestions\` (
        \`id\` varchar(36) NOT NULL,
        \`sectionId\` varchar(36) NOT NULL,
        \`code\` varchar(100) NOT NULL,
        \`question\` text NOT NULL,
        \`type\` enum(
          'YES_NO',
          'YES_NO_WITH_DETAILS',
          'NUMBER',
          'NUMBER_GROUP',
          'TEXT',
          'TEXTAREA',
          'DATE',
          'SELECT',
          'MULTI_SELECT',
          'DOCUMENT_CHECKLIST',
          'SIGNAL_FUNCTION',
          'UNRESOLVED'
        ) NOT NULL,
        \`order\` int NOT NULL,
        \`isRequired\` tinyint NOT NULL DEFAULT 1,
        \`isAnswerable\` tinyint NOT NULL DEFAULT 1,
        \`configuration\` json NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
          ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`IDX_assessmentQuestions_sectionId_code\`
          (\`sectionId\`, \`code\`),
        INDEX \`IDX_assessmentQuestions_sectionId_order\`
          (\`sectionId\`, \`order\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_assessmentQuestions_sectionId\`
          FOREIGN KEY (\`sectionId\`)
          REFERENCES \`assessmentSections\` (\`id\`)
          ON DELETE RESTRICT
          ON UPDATE NO ACTION
      ) ENGINE=InnoDB
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP TABLE IF EXISTS `assessmentQuestions`',
    );

    await queryRunner.query(
      'DROP TABLE IF EXISTS `assessmentSections`',
    );

    await queryRunner.query(
      'DROP TABLE IF EXISTS `assessmentTemplates`',
    );
  }
}
