import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPdfStorageToModuleSections1797030000000
  implements MigrationInterface
{
  name = 'AddPdfStorageToModuleSections1797030000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE module_sections
      ADD COLUMN storageKey varchar(500) NULL,
      ADD COLUMN fileName varchar(255) NULL,
      ADD COLUMN mimeType varchar(100) NULL,
      ADD COLUMN fileSize int NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE module_sections
      DROP COLUMN fileSize,
      DROP COLUMN mimeType,
      DROP COLUMN fileName,
      DROP COLUMN storageKey
    `);
  }
}
