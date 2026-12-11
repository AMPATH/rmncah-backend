import type { MigrationInterface, QueryRunner } from 'typeorm';

export class UpdateTransNzoiaSubCountyCodes1796810000000
  implements MigrationInterface
{
  name = 'UpdateTransNzoiaSubCountyCodes1796810000000';

  private readonly mappings = [
    { oldCode: '2601', oldName: 'TRANS NZOIA WEST', newCode: '02601', newName: 'CHERANGANY' },
    { oldCode: '2602', oldName: 'TRANS NZOIA EAST', newCode: '02602', newName: 'ENDEBESS' },
    { oldCode: '2603', oldName: 'KWANZA', newCode: '02603', newName: 'KIMININI' },
    { oldCode: '2604', oldName: 'ENDEBESS', newCode: '02604', newName: 'KWANZA' },
    { oldCode: '2605', oldName: 'KIMININI', newCode: '02605', newName: 'SABOTI' },
  ];

  public async up(queryRunner: QueryRunner): Promise<void> {
    const counties: Array<{ id: string }> = await queryRunner.query(
      "SELECT id FROM counties WHERE code = '026' AND deletedAt IS NULL",
    );

    if (counties.length !== 1) {
      throw new Error(`Expected one active Trans Nzoia county; found ${counties.length}.`);
    }

    const countyId = counties[0].id;
    const ids: string[] = [];

    for (const mapping of this.mappings) {
      const rows: Array<{ id: string; name: string }> = await queryRunner.query(
        `SELECT id, name FROM subCounties
         WHERE code = ? AND countyId = ? AND deletedAt IS NULL`,
        [mapping.oldCode, countyId],
      );

      if (rows.length !== 1 || rows[0].name !== mapping.oldName) {
        throw new Error(
          `Unexpected starting state for ${mapping.oldCode}: expected "${mapping.oldName}", found ${rows.length ? rows[0].name : 'no record'}.`,
        );
      }

      const conflicts: Array<{ id: string }> = await queryRunner.query(
        'SELECT id FROM subCounties WHERE code = ? AND id <> ?',
        [mapping.newCode, rows[0].id],
      );

      if (conflicts.length) {
        throw new Error(`Target code ${mapping.newCode} is already in use.`);
      }

      ids.push(rows[0].id);
    }

    // Move names out of the way before assigning the final unique names.
    for (let i = 0; i < this.mappings.length; i++) {
      await queryRunner.query(
        `UPDATE subCounties
         SET name = ?
         WHERE id = ?`,
        [`__TN_MIGRATION_${i + 1}__`, ids[i]],
      );
    }

    for (let i = 0; i < this.mappings.length; i++) {
      const mapping = this.mappings[i];

      await queryRunner.query(
        `UPDATE subCounties
         SET code = ?, name = ?, updatedAt = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [mapping.newCode, mapping.newName, ids[i]],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const counties: Array<{ id: string }> = await queryRunner.query(
      "SELECT id FROM counties WHERE code = '026' AND deletedAt IS NULL",
    );

    if (counties.length !== 1) {
      throw new Error(`Expected one active Trans Nzoia county; found ${counties.length}.`);
    }

    const countyId = counties[0].id;
    const ids: string[] = [];

    for (const mapping of this.mappings) {
      const rows: Array<{ id: string; name: string }> = await queryRunner.query(
        `SELECT id, name FROM subCounties
         WHERE code = ? AND countyId = ? AND deletedAt IS NULL`,
        [mapping.newCode, countyId],
      );

      if (rows.length !== 1 || rows[0].name !== mapping.newName) {
        throw new Error(`Cannot safely revert ${mapping.newCode}; its current state differs from the migration result.`);
      }

      const conflicts: Array<{ id: string }> = await queryRunner.query(
        'SELECT id FROM subCounties WHERE code = ? AND id <> ?',
        [mapping.oldCode, rows[0].id],
      );

      if (conflicts.length) {
        throw new Error(`Cannot revert: old code ${mapping.oldCode} is already in use.`);
      }

      ids.push(rows[0].id);
    }

    for (let i = 0; i < this.mappings.length; i++) {
      await queryRunner.query(
        'UPDATE subCounties SET name = ? WHERE id = ?',
        [`__TN_ROLLBACK_${i + 1}__`, ids[i]],
      );
    }

    for (let i = 0; i < this.mappings.length; i++) {
      const mapping = this.mappings[i];

      await queryRunner.query(
        `UPDATE subCounties
         SET code = ?, name = ?, updatedAt = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [mapping.oldCode, mapping.oldName, ids[i]],
      );
    }
  }
}
