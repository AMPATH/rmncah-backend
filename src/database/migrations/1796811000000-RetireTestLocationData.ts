import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Retires legacy test facilities and Community Units.
 *
 * Preserves records and foreign-key relationships for historical data.
 */
export class RetireTestLocationData1796811000000
  implements MigrationInterface
{
  name = 'RetireTestLocationData1796811000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Facilities have no deletedAt column. Deactivate them instead.
    await queryRunner.query(`
      UPDATE facilities
      SET isActive = 0,
          updatedAt = CURRENT_TIMESTAMP(6)
      WHERE mflCode LIKE 'TEST-%'
        AND isActive <> 0
    `);

    // Retire test Community Units while preserving their records.
    await queryRunner.query(`
      UPDATE communityUnits
      SET isActive = 0,
          deletedAt = COALESCE(deletedAt, CURRENT_TIMESTAMP(6)),
          updatedAt = CURRENT_TIMESTAMP(6)
      WHERE name LIKE 'TEST%'
        AND facilityId IN (
          SELECT id
          FROM facilities
          WHERE mflCode LIKE 'TEST-%'
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Restore the known original test-data state.
    await queryRunner.query(`
      UPDATE communityUnits
      SET isActive = 1,
          deletedAt = NULL,
          updatedAt = CURRENT_TIMESTAMP(6)
      WHERE name LIKE 'TEST%'
        AND facilityId IN (
          SELECT id
          FROM facilities
          WHERE mflCode LIKE 'TEST-%'
        )
    `);

    await queryRunner.query(`
      UPDATE facilities
      SET isActive = 1,
          updatedAt = CURRENT_TIMESTAMP(6)
      WHERE mflCode LIKE 'TEST-%'
    `);
  }
}
