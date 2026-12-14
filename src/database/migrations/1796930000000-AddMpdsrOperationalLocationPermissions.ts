import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMpdsrOperationalLocationPermissions1796930000000 implements MigrationInterface {
  name = 'AddMpdsrOperationalLocationPermissions1796930000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const permissions = [
      {
        code: 'mpdsr.locations.read',
        name: 'View Operational Locations',
        description:
          'View locations permitted by the user organizational scope for MPDSR workflows.',
      },
      {
        code: 'mpdsr.facilities.read',
        name: 'View Operational Facilities',
        description:
          'View facilities permitted by the user organizational scope for MPDSR workflows.',
      },
      {
        code: 'mpdsr.community_units.read',
        name: 'View Operational Community Units',
        description:
          'View community units permitted by the user organizational scope for MPDSR workflows.',
      },
    ];

    for (const permission of permissions) {
      await queryRunner.query(
        `
          INSERT INTO permissions
            (id, code, name, description, module, createdAt, updatedAt)
          SELECT
            UUID(), ?, ?, ?, 'MPDSR', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
          WHERE NOT EXISTS (
            SELECT 1
            FROM permissions
            WHERE code = ?
          )
        `,
        [
          permission.code,
          permission.name,
          permission.description,
          permission.code,
        ],
      );
    }

    const roleCodes = [
      'CHA',
      'FACILITY_REPORTER',
      'FACILITY_CHAIR',
      'FACILITY_IN_CHARGE',
      'SUBCOUNTY_COORDINATOR',
      'COUNTY_SURVEILLANCE_LEAD',
    ];

    for (const roleCode of roleCodes) {
      const roles = await queryRunner.query(
        `SELECT id FROM roles WHERE code = ?`,
        [roleCode],
      );

      if (roles.length !== 1) {
        throw new Error(
          'MPDSR operational location permission migration aborted: expected role ' +
            roleCode +
            '.',
        );
      }

      await queryRunner.query(
        `
          INSERT INTO rolePermissions
            (id, roleId, permissionId, createdAt)
          SELECT
            UUID(), r.id, p.id, CURRENT_TIMESTAMP
          FROM roles r
          CROSS JOIN permissions p
          WHERE r.id = ?
            AND p.module = 'MPDSR'
            AND p.code IN (
              'mpdsr.locations.read',
              'mpdsr.facilities.read',
              'mpdsr.community_units.read'
            )
            AND NOT EXISTS (
              SELECT 1
              FROM rolePermissions rp
              WHERE rp.roleId = r.id
                AND rp.permissionId = p.id
            )
        `,
        [roles[0].id],
      );
    }
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {}
}
