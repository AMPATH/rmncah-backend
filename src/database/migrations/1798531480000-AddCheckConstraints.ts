import type { MigrationInterface, QueryRunner } from 'typeorm';

// TypeORM does not generate CHECK constraints for MySQL, so they live here.
const constraints = [
  {
    table: 'userOrganizationAssignments',
    name: 'CHK_userOrganizationAssignments_exactlyOneOrganization',
    level: 'level',
  },
  {
    table: 'caseRecommendationAssignments',
    name: 'CHK_caseRecommendationAssignments_exactlyOneTarget',
    level: 'targetLevel',
  },
];

export class AddCheckConstraints1798531480000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const { table, name, level } of constraints) {
      await queryRunner.query(`ALTER TABLE ${table} ADD CONSTRAINT ${name} CHECK (
        (${level} = 'COUNTY' AND countyId IS NOT NULL AND subCountyId IS NULL AND facilityId IS NULL AND communityUnitId IS NULL)
        OR (${level} = 'SUB_COUNTY' AND countyId IS NULL AND subCountyId IS NOT NULL AND facilityId IS NULL AND communityUnitId IS NULL)
        OR (${level} = 'FACILITY' AND countyId IS NULL AND subCountyId IS NULL AND facilityId IS NOT NULL AND communityUnitId IS NULL)
        OR (${level} = 'COMMUNITY' AND countyId IS NULL AND subCountyId IS NULL AND facilityId IS NULL AND communityUnitId IS NOT NULL)
      )`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const { table, name } of constraints) {
      await queryRunner.query(`ALTER TABLE ${table} DROP CHECK ${name}`);
    }
  }
}
