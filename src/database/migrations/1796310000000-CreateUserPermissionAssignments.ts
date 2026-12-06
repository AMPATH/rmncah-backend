import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUserPermissionAssignments1796310000000
  implements MigrationInterface
{
  name = 'CreateUserPermissionAssignments1796310000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`userPermissionAssignments\` (
        \`id\` varchar(36) NOT NULL,
        \`userId\` varchar(36) NOT NULL,
        \`permissionId\` varchar(36) NOT NULL,
        \`organizationAssignmentId\` varchar(36) NULL,
        \`grantedBy\` varchar(36) NULL,
        \`grantedAt\` datetime NOT NULL,
        \`expiresAt\` datetime NULL,
        \`revokedAt\` datetime NULL,
        \`revokedBy\` varchar(36) NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
          ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX \`IDX_userPermissionAssignments_scope\`
          (\`userId\`, \`permissionId\`, \`organizationAssignmentId\`, \`revokedAt\`, \`expiresAt\`),
        INDEX \`IDX_userPermissionAssignments_user_granted\`
          (\`userId\`, \`grantedAt\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_userPermissionAssignments_user\`
          FOREIGN KEY (\`userId\`) REFERENCES \`users\` (\`id\`)
          ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT \`FK_userPermissionAssignments_permission\`
          FOREIGN KEY (\`permissionId\`) REFERENCES \`permissions\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT \`FK_userPermissionAssignments_org\`
          FOREIGN KEY (\`organizationAssignmentId\`)
          REFERENCES \`userOrganizationAssignments\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT \`FK_userPermissionAssignments_grantedBy\`
          FOREIGN KEY (\`grantedBy\`) REFERENCES \`users\` (\`id\`)
          ON DELETE SET NULL ON UPDATE NO ACTION,
        CONSTRAINT \`FK_userPermissionAssignments_revokedBy\`
          FOREIGN KEY (\`revokedBy\`) REFERENCES \`users\` (\`id\`)
          ON DELETE SET NULL ON UPDATE NO ACTION
      ) ENGINE=InnoDB
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP TABLE \`userPermissionAssignments\`',
    );
  }
}
