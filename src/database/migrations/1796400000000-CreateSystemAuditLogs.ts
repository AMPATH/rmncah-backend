import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Turns the RBAC-only audit table into the system-wide audit table.
 * The table is renamed (not recreated), so every existing record is kept;
 * existing rows are backfilled as module RBAC / status SUCCESS.
 */
export class CreateSystemAuditLogs1796400000000 implements MigrationInterface {
  name = 'CreateSystemAuditLogs1796400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('RENAME TABLE \`rbacAuditLogs\` TO \`auditLogs\`');

    await queryRunner.query(`
      ALTER TABLE \`auditLogs\`
        RENAME INDEX \`IDX_rbacAuditLogs_entity\` TO \`IDX_auditLogs_entity\`,
        RENAME INDEX \`IDX_rbacAuditLogs_actor\` TO \`IDX_auditLogs_actor\`
    `);

    // Defaults backfill the existing rows; they are dropped right after.
    await queryRunner.query(`
      ALTER TABLE \`auditLogs\`
        ADD COLUMN \`module\` varchar(30) NOT NULL DEFAULT 'RBAC' AFTER \`id\`,
        ADD COLUMN \`status\` varchar(20) NOT NULL DEFAULT 'SUCCESS' AFTER \`action\`,
        ADD COLUMN \`description\` varchar(255) NULL AFTER \`entityId\`,
        ADD COLUMN \`organizationId\` varchar(36) NULL AFTER \`description\`,
        ADD COLUMN \`requestId\` varchar(64) NULL AFTER \`organizationId\`,
        ADD COLUMN \`ipAddress\` varchar(45) NULL AFTER \`requestId\`,
        ADD COLUMN \`userAgent\` varchar(512) NULL AFTER \`ipAddress\`,
        ADD COLUMN \`beforeValues\` json NULL AFTER \`userAgent\`,
        ADD COLUMN \`afterValues\` json NULL AFTER \`beforeValues\`,
        ADD COLUMN \`metadata\` json NULL AFTER \`afterValues\`,
        MODIFY COLUMN \`entityId\` varchar(36) NULL
    `);

    await queryRunner.query(`
      ALTER TABLE \`auditLogs\`
        ALTER COLUMN \`module\` DROP DEFAULT,
        ALTER COLUMN \`status\` DROP DEFAULT
    `);

    await queryRunner.query(`
      ALTER TABLE \`auditLogs\`
        ADD INDEX \`IDX_auditLogs_module_action\` (\`module\`, \`action\`),
        ADD INDEX \`IDX_auditLogs_status\` (\`status\`),
        ADD INDEX \`IDX_auditLogs_organization\` (\`organizationId\`),
        ADD INDEX \`IDX_auditLogs_createdAt\` (\`createdAt\`)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // The old table can only hold RBAC rows with an entityId.
    await queryRunner.query(
      "DELETE FROM \`auditLogs\` WHERE \`module\` <> 'RBAC' OR \`entityId\` IS NULL",
    );

    await queryRunner.query(`
      ALTER TABLE \`auditLogs\`
        DROP INDEX \`IDX_auditLogs_module_action\`,
        DROP INDEX \`IDX_auditLogs_status\`,
        DROP INDEX \`IDX_auditLogs_organization\`,
        DROP INDEX \`IDX_auditLogs_createdAt\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`auditLogs\`
        DROP COLUMN \`metadata\`,
        DROP COLUMN \`afterValues\`,
        DROP COLUMN \`beforeValues\`,
        DROP COLUMN \`userAgent\`,
        DROP COLUMN \`ipAddress\`,
        DROP COLUMN \`requestId\`,
        DROP COLUMN \`organizationId\`,
        DROP COLUMN \`description\`,
        DROP COLUMN \`status\`,
        DROP COLUMN \`module\`,
        MODIFY COLUMN \`entityId\` varchar(36) NOT NULL
    `);

    await queryRunner.query(`
      ALTER TABLE \`auditLogs\`
        RENAME INDEX \`IDX_auditLogs_entity\` TO \`IDX_rbacAuditLogs_entity\`,
        RENAME INDEX \`IDX_auditLogs_actor\` TO \`IDX_rbacAuditLogs_actor\`
    `);

    await queryRunner.query('RENAME TABLE \`auditLogs\` TO \`rbacAuditLogs\`');
  }
}
