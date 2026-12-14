import { MigrationInterface, QueryRunner } from 'typeorm';

const PERMISSION_CODES = [
  'platform.audit_logs.read',
  'platform.recommendation_escalations.read',
  'platform.facilities.import',
  'platform.facilities.create',
  'platform.facilities.read',
  'platform.facilities.update',
  'platform.facilities.activate',
  'platform.facilities.deactivate',
  'platform.community_units.create',
  'platform.community_units.read',
  'platform.community_units.update',
  'platform.community_units.delete',
];

export class GrantMissingPlatformPermissionsToSystemAdmin1796960000000
  implements MigrationInterface
{
  name = 'GrantMissingPlatformPermissionsToSystemAdmin1796960000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const roles = await queryRunner.query(
      `SELECT id FROM roles WHERE code = 'SYSTEM_ADMIN'`,
    );
    if (roles.length !== 1) {
      throw new Error(
        'Expected exactly one SYSTEM_ADMIN role. Run the RBAC seed first.',
      );
    }

    const placeholders = PERMISSION_CODES.map(() => '?').join(',');
    await queryRunner.query(
      `
        INSERT INTO rolePermissions (id, roleId, permissionId, createdAt)
        SELECT UUID(), ?, p.id, CURRENT_TIMESTAMP
        FROM permissions p
        WHERE p.code IN (${placeholders})
          AND NOT EXISTS (
            SELECT 1 FROM rolePermissions rp
            WHERE rp.roleId = ? AND rp.permissionId = p.id
          )
      `,
      [roles[0].id, ...PERMISSION_CODES, roles[0].id],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const placeholders = PERMISSION_CODES.map(() => '?').join(',');
    await queryRunner.query(
      `
        DELETE rp FROM rolePermissions rp
        JOIN roles r ON r.id = rp.roleId
        JOIN permissions p ON p.id = rp.permissionId
        WHERE r.code = 'SYSTEM_ADMIN' AND p.code IN (${placeholders})
      `,
      PERMISSION_CODES,
    );
  }
}
