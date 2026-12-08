
import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMenteeReportsReadPermission1796633492699
  implements MigrationInterface
{
  name = 'AddMenteeReportsReadPermission1796633492699';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const records = await queryRunner.query(`
      SELECT
        r.\`id\` AS roleId,
        p.\`id\` AS permissionId
      FROM \`roles\` r
      CROSS JOIN \`permissions\` p
      WHERE r.\`code\` = 'MENTEE'
        AND p.\`code\` = 'emonc.reports.read'
        AND p.\`module\` = 'EMONC'
    `);

    if (records.length !== 1) {
      throw new Error(
        'Mentee reports permission migration aborted: expected MENTEE role and emonc.reports.read permission.',
      );
    }

    const { roleId, permissionId } = records[0];

    await queryRunner.query(
      `
        INSERT INTO \`rolePermissions\`
          (\`id\`, \`roleId\`, \`permissionId\`, \`createdAt\`)
        SELECT UUID(), ?, ?, CURRENT_TIMESTAMP
        WHERE NOT EXISTS (
          SELECT 1
          FROM \`rolePermissions\`
          WHERE \`roleId\` = ?
            AND \`permissionId\` = ?
        )
      `,
      [roleId, permissionId, roleId, permissionId],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE rp
      FROM \`rolePermissions\` rp
      INNER JOIN \`roles\` r ON r.\`id\` = rp.\`roleId\`
      INNER JOIN \`permissions\` p ON p.\`id\` = rp.\`permissionId\`
      WHERE r.\`code\` = 'MENTEE'
        AND p.\`code\` = 'emonc.reports.read'
        AND p.\`module\` = 'EMONC'
    `);
  }
}
