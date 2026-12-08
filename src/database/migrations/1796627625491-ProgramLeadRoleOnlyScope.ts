
import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProgramLeadRoleOnlyScope1796627625491
  implements MigrationInterface
{
  name = 'ProgramLeadRoleOnlyScope1796627625491';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE roles
      SET
        scopeType = 'ROLE_ONLY',
        organizationLevel = NULL
      WHERE
        code = 'PROGRAM_LEAD'
        AND module = 'EMONC'
        AND scopeType = 'ORGANIZATION'
        AND organizationLevel = 'COUNTY'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE roles
      SET
        scopeType = 'ORGANIZATION',
        organizationLevel = 'COUNTY'
      WHERE
        code = 'PROGRAM_LEAD'
        AND module = 'EMONC'
        AND scopeType = 'ROLE_ONLY'
        AND organizationLevel IS NULL
    `);
  }
}
