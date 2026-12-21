import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSeaweedStorageKeysToEmoncFiles1797020000000
  implements MigrationInterface
{
  name = 'AddSeaweedStorageKeysToEmoncFiles1797020000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE content_library
      ADD COLUMN storageKey varchar(500) NULL
    `);

    await queryRunner.query(`
      ALTER TABLE learning_materials
      ADD COLUMN storageKey varchar(500) NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE learning_materials
      DROP COLUMN storageKey
    `);

    await queryRunner.query(`
      ALTER TABLE content_library
      DROP COLUMN storageKey
    `);
  }
}
