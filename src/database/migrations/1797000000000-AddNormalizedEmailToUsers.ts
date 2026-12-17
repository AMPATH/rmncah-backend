import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddNormalizedEmailToUsers1797000000000
  implements MigrationInterface
{
  name = 'AddNormalizedEmailToUsers1797000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE users ADD COLUMN normalizedEmail VARCHAR(255) NULL`,
    );

    // Preserve the complete email address, including plus-addressing
    // and dots. Only trim whitespace and normalize letter casing.
    await queryRunner.query(`
      UPDATE users
      SET normalizedEmail = LOWER(TRIM(email))
    `);

    const duplicates = await queryRunner.query(`
      SELECT normalizedEmail, COUNT(*) AS accounts, GROUP_CONCAT(email) AS emails
      FROM users GROUP BY normalizedEmail HAVING COUNT(*) > 1
    `);
    if (duplicates.length > 0) {
      throw new Error(
        'Cannot enforce one account per mailbox: these people have several accounts. ' +
          'Give each account its own address, or remove the extras, then re-run. ' +
          JSON.stringify(duplicates),
      );
    }

    await queryRunner.query(
      `ALTER TABLE users MODIFY normalizedEmail VARCHAR(255) NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX UQ_users_normalizedEmail ON users (normalizedEmail)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX UQ_users_normalizedEmail ON users`);
    await queryRunner.query(`ALTER TABLE users DROP COLUMN normalizedEmail`);
  }
}
