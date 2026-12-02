import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRoleScopesAndCountyMentorPermission1796116683815
  implements MigrationInterface
{
  name = 'AddRoleScopesAndCountyMentorPermission1796116683815';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Add scope columns only if missing. MySQL DDL is not transactional, so a
    // failed earlier run may already have created them.
    const existingColumns: Array<{ columnName: string }> =
      await queryRunner.query(`
        SELECT COLUMN_NAME AS columnName
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'roles'
          AND COLUMN_NAME IN ('scopeType', 'organizationLevel')
      `);

    const existingColumnNames = new Set(
      existingColumns.map((column) => column.columnName),
    );

    if (!existingColumnNames.has('scopeType')) {
      await queryRunner.query(`
        ALTER TABLE \`roles\`
        ADD \`scopeType\` enum ('PLATFORM', 'ORGANIZATION', 'ROLE_ONLY') NULL
      `);
    }

    if (!existingColumnNames.has('organizationLevel')) {
      await queryRunner.query(`
        ALTER TABLE \`roles\`
        ADD \`organizationLevel\` enum ('COUNTY', 'SUB_COUNTY', 'FACILITY', 'COMMUNITY') NULL
      `);
    }

    // Backfill the established role scopes.
    await queryRunner.query(`
      UPDATE \`roles\`
      SET
        \`scopeType\` = CASE \`code\`
          WHEN 'SYSTEM_ADMIN' THEN 'PLATFORM'
          WHEN 'PCN_COORDINATOR' THEN 'ROLE_ONLY'
          ELSE 'ORGANIZATION'
        END,
        \`organizationLevel\` = CASE \`code\`
          WHEN 'SYSTEM_ADMIN' THEN NULL
          WHEN 'CHA' THEN 'COMMUNITY'
          WHEN 'CHP' THEN 'COMMUNITY'
          WHEN 'FACILITY_REPORTER' THEN 'FACILITY'
          WHEN 'FACILITY_CHAIR' THEN 'FACILITY'
          WHEN 'FACILITY_IN_CHARGE' THEN 'FACILITY'
          WHEN 'PCN_COORDINATOR' THEN NULL
          WHEN 'SUBCOUNTY_COORDINATOR' THEN 'SUB_COUNTY'
          WHEN 'COUNTY_SURVEILLANCE_LEAD' THEN 'COUNTY'
          WHEN 'PROGRAM_LEAD' THEN 'COUNTY'
          WHEN 'COUNTY_MENTOR_RH' THEN 'COUNTY'
          WHEN 'MENTOR' THEN 'FACILITY'
          WHEN 'MENTEE' THEN 'FACILITY'
          ELSE NULL
        END
    `);

    // Do not guess the scope of an unrecognized or newly introduced role.
    const [unscopedResult] = await queryRunner.query(`
      SELECT COUNT(*) AS count
      FROM \`roles\`
      WHERE \`scopeType\` IS NULL
    `);

    if (Number(unscopedResult.count) > 0) {
      throw new Error(
        'Role scope migration aborted: one or more roles have no defined scope. Add an explicit mapping before retrying.',
      );
    }

    await queryRunner.query(`
      ALTER TABLE \`roles\`
      MODIFY \`scopeType\` enum ('PLATFORM', 'ORGANIZATION', 'ROLE_ONLY') NOT NULL
    `);

    // Resolve the permission and both roles by their stable codes.
    const records = await queryRunner.query(`
      SELECT
        r.\`code\` AS roleCode,
        r.\`id\` AS roleId,
        p.\`id\` AS permissionId
      FROM \`roles\` r
      CROSS JOIN \`permissions\` p
      WHERE r.\`code\` IN ('PROGRAM_LEAD', 'COUNTY_MENTOR_RH')
        AND p.\`code\` = 'emonc.users.create_mentor_mentee'
    `);

    const programLead = records.find(
      (record: { roleCode: string }) => record.roleCode === 'PROGRAM_LEAD',
    );
    const countyMentor = records.find(
      (record: { roleCode: string }) => record.roleCode === 'COUNTY_MENTOR_RH',
    );

    if (
      !programLead ||
      !countyMentor ||
      programLead.permissionId !== countyMentor.permissionId
    ) {
      throw new Error(
        'Role permission migration aborted: expected PROGRAM_LEAD, COUNTY_MENTOR_RH, and emonc.users.create_mentor_mentee records were not all found.',
      );
    }

    // Remove the old grant from PROGRAM_LEAD.
    await queryRunner.query(
      `
        DELETE FROM \`rolePermissions\`
        WHERE \`roleId\` = ?
          AND \`permissionId\` = ?
      `,
      [programLead.roleId, programLead.permissionId],
    );

    // Grant the permission to COUNTY_MENTOR_RH only if it is not already present.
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
      [
        countyMentor.roleId,
        countyMentor.permissionId,
        countyMentor.roleId,
        countyMentor.permissionId,
      ],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const records = await queryRunner.query(`
      SELECT
        r.\`code\` AS roleCode,
        r.\`id\` AS roleId,
        p.\`id\` AS permissionId
      FROM \`roles\` r
      CROSS JOIN \`permissions\` p
      WHERE r.\`code\` IN ('PROGRAM_LEAD', 'COUNTY_MENTOR_RH')
        AND p.\`code\` = 'emonc.users.create_mentor_mentee'
    `);

    const programLead = records.find(
      (record: { roleCode: string }) => record.roleCode === 'PROGRAM_LEAD',
    );
    const countyMentor = records.find(
      (record: { roleCode: string }) => record.roleCode === 'COUNTY_MENTOR_RH',
    );

    if (
      !programLead ||
      !countyMentor ||
      programLead.permissionId !== countyMentor.permissionId
    ) {
      throw new Error(
        'Role permission rollback aborted: expected role and permission records were not found.',
      );
    }

    // Restore the permission to PROGRAM_LEAD.
    await queryRunner.query(
      `
        DELETE FROM \`rolePermissions\`
        WHERE \`roleId\` = ?
          AND \`permissionId\` = ?
      `,
      [countyMentor.roleId, countyMentor.permissionId],
    );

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
      [
        programLead.roleId,
        programLead.permissionId,
        programLead.roleId,
        programLead.permissionId,
      ],
    );

    // Preserve the scope columns: they may have existed before this migration.
  }
}
