import { MigrationInterface, QueryRunner } from 'typeorm';

export class DynamicRbac1796300000000 implements MigrationInterface {
  name = 'DynamicRbac1796300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`rbacAuditLogs\` (
        \`id\` varchar(36) NOT NULL,
        \`actorUserId\` varchar(36) NULL,
        \`action\` varchar(50) NOT NULL,
        \`entityType\` varchar(50) NOT NULL,
        \`entityId\` varchar(36) NOT NULL,
        \`details\` json NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        INDEX \`IDX_rbacAuditLogs_entity\` (\`entityType\`, \`entityId\`),
        INDEX \`IDX_rbacAuditLogs_actor\` (\`actorUserId\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE \`rbacAuditLogs\`');
  }
}
