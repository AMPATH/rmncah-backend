import { MigrationInterface, QueryRunner } from 'typeorm';

// Lets an administrator take a role's permission away from one person:
// existing rows are grants; REMOVE rows subtract a permission their roles give.
export class AddEffectToUserPermissionAssignments1796400000001 implements MigrationInterface {
  name = 'AddEffectToUserPermissionAssignments1796400000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "ALTER TABLE `userPermissionAssignments` ADD `effect` enum('GRANT', 'REMOVE') NOT NULL DEFAULT 'GRANT' AFTER `organizationAssignmentId`",
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "DELETE FROM `userPermissionAssignments` WHERE `effect` = 'REMOVE'",
    );
    await queryRunner.query(
      'ALTER TABLE `userPermissionAssignments` DROP COLUMN `effect`',
    );
  }
}
