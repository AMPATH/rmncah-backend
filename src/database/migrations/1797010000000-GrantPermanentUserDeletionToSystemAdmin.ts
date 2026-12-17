import { MigrationInterface, QueryRunner } from 'typeorm';

export class GrantPermanentUserDeletionToSystemAdmin1797010000000
  implements MigrationInterface
{
  name = 'GrantPermanentUserDeletionToSystemAdmin1797010000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const roles = await queryRunner.query(
      `SELECT id FROM roles WHERE code = 'SYSTEM_ADMIN'`,
    );

    if (roles.length !== 1) {
      throw new Error(
        'Expected exactly one SYSTEM_ADMIN role. Run the RBAC seed first.',
      );
    }

    const permissions = await queryRunner.query(
      `SELECT id FROM permissions
       WHERE code = 'platform.users.delete_permanently'`,
    );

    if (permissions.length !== 1) {
      throw new Error(
        'Expected platform.users.delete_permanently permission. Run the RBAC seed first.',
      );
    }

    await queryRunner.query(
      `
        INSERT INTO rolePermissions (id, roleId, permissionId, createdAt)
        SELECT UUID(), ?, ?, CURRENT_TIMESTAMP
        WHERE NOT EXISTS (
          SELECT 1
          FROM rolePermissions
          WHERE roleId = ? AND permissionId = ?
        )
      `,
      [
        roles[0].id,
        permissions[0].id,
        roles[0].id,
        permissions[0].id,
      ],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `
        DELETE rp
        FROM rolePermissions rp
        JOIN roles r ON r.id = rp.roleId
        JOIN permissions p ON p.id = rp.permissionId
        WHERE r.code = 'SYSTEM_ADMIN'
          AND p.code = 'platform.users.delete_permanently'
      `,
    );
  }
}
