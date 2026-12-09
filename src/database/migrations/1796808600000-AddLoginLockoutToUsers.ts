import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLoginLockoutToUsers1796808600000 implements MigrationInterface {
  name = 'AddLoginLockoutToUsers1796808600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `users` ADD `failedLoginAttempts` int UNSIGNED NOT NULL DEFAULT 0',
    );
    await queryRunner.query(
      'ALTER TABLE `users` ADD `lastFailedLoginAt` datetime NULL',
    );
    await queryRunner.query(
      'ALTER TABLE `users` ADD `lockedUntil` datetime NULL',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE `users` DROP COLUMN `lockedUntil`');
    await queryRunner.query(
      'ALTER TABLE `users` DROP COLUMN `lastFailedLoginAt`',
    );
    await queryRunner.query(
      'ALTER TABLE `users` DROP COLUMN `failedLoginAttempts`',
    );
  }
}
