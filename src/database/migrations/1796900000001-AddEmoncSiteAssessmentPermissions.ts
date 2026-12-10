
import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddEmoncSiteAssessmentPermissions1796900000001
  implements MigrationInterface
{
  name = 'AddEmoncSiteAssessmentPermissions1796900000001';

  private readonly permissions = [
    {
      code: 'emonc.site_assessments.create',
      name: 'Create Site Assessments',
      description:
        'Create facility site assessment training needs records.',
    },
    {
      code: 'emonc.site_assessments.read',
      name: 'View Site Assessments',
      description:
        'View facility site assessment training needs records.',
    },
    {
      code: 'emonc.site_assessments.update',
      name: 'Update Site Assessments',
      description:
        'Update and submit facility site assessment training needs records.',
    },
  ];

  public async up(queryRunner: QueryRunner): Promise<void> {
    const roles = await queryRunner.query(`
      SELECT id
      FROM roles
      WHERE code = 'MENTOR'
    `);

    if (roles.length !== 1) {
      throw new Error(
        'Site assessment permissions migration aborted: expected exactly one MENTOR role.',
      );
    }

    const mentorRoleId = roles[0].id;

    for (const permission of this.permissions) {
      await queryRunner.query(
        `
          INSERT INTO permissions
            (id, code, name, description, module, createdAt, updatedAt)
          SELECT
            UUID(), ?, ?, ?, 'EMONC', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
          WHERE NOT EXISTS (
            SELECT 1
            FROM permissions
            WHERE code = ?
              AND module = 'EMONC'
          )
        `,
        [
          permission.code,
          permission.name,
          permission.description,
          permission.code,
        ],
      );

      const records = await queryRunner.query(
        `
          SELECT id
          FROM permissions
          WHERE code = ?
            AND module = 'EMONC'
        `,
        [permission.code],
      );

      if (records.length !== 1) {
        throw new Error(
          `Site assessment permissions migration aborted: expected exactly one ${permission.code} permission.`,
        );
      }

      const permissionId = records[0].id;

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
        [
          mentorRoleId,
          permissionId,
          mentorRoleId,
          permissionId,
        ],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const permission of this.permissions) {
      await queryRunner.query(
        `
          DELETE rp
          FROM rolePermissions rp
          INNER JOIN roles r ON r.id = rp.roleId
          INNER JOIN permissions p ON p.id = rp.permissionId
          WHERE r.code = 'MENTOR'
            AND p.code = ?
            AND p.module = 'EMONC'
        `,
        [permission.code],
      );
    }
  }
}
