import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddEmoncOperationalFacilityPermission1796940000000 implements MigrationInterface {
  name = 'AddEmoncOperationalFacilityPermission1796940000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `
        INSERT INTO permissions
          (id, code, name, description, module, createdAt, updatedAt)
        SELECT
          UUID(),
          'emonc.facilities.read',
          'View Operational Facilities',
          'View active facilities permitted by the user organizational scope for EmONC workflows.',
          'EMONC',
          CURRENT_TIMESTAMP,
          CURRENT_TIMESTAMP
        WHERE NOT EXISTS (
          SELECT 1
          FROM permissions
          WHERE code = 'emonc.facilities.read'
        )
      `,
    );

    const roleCodes = ['COUNTY_MENTOR_RH', 'MENTOR'];

    for (const roleCode of roleCodes) {
      const records = await queryRunner.query(
        `
          SELECT
            r.id AS roleId,
            p.id AS permissionId
          FROM roles r
          CROSS JOIN permissions p
          WHERE r.code = ?
            AND p.code = 'emonc.facilities.read'
            AND p.module = 'EMONC'
        `,
        [roleCode],
      );

      if (records.length !== 1) {
        throw new Error(
          'EmONC operational facility permission migration aborted: expected role ' +
            roleCode +
            ' and emonc.facilities.read permission.',
        );
      }

      const { roleId, permissionId } = records[0];

      await queryRunner.query(
        `
          INSERT INTO rolePermissions
            (id, roleId, permissionId, createdAt)
          SELECT UUID(), ?, ?, CURRENT_TIMESTAMP
          WHERE NOT EXISTS (
            SELECT 1
            FROM rolePermissions
            WHERE roleId = ?
              AND permissionId = ?
          )
        `,
        [roleId, permissionId, roleId, permissionId],
      );
    }
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {}
}
