import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSectionTeachingContentAndCompletion1797020000001
  implements MigrationInterface
{
  name = 'AddSectionTeachingContentAndCompletion1797020000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE module_sections
      ADD COLUMN content JSON NULL
    `);

    await queryRunner.query(`
      ALTER TABLE sectionProgress
      ADD COLUMN contentCompletedAt DATETIME NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE sectionProgress
      DROP COLUMN contentCompletedAt
    `);

    await queryRunner.query(`
      ALTER TABLE module_sections
      DROP COLUMN content
    `);
  }
}