import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDeclinedRecommendationAssignmentWorkflow1795760000000
  implements MigrationInterface
{
  name = 'AddDeclinedRecommendationAssignmentWorkflow1795760000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`caseRecommendationAssignments\`
      ADD \`declinedAt\` datetime NULL
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseRecommendationAssignments\`
      ADD \`acceptedBy\` varchar(36) NULL,
      ADD \`acceptedAt\` datetime NULL,
      ADD \`declinedBy\` varchar(36) NULL
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseRecommendationAssignments\`
      ADD CONSTRAINT \`FK_09aea3169e04b9e15d4ee3a5672\`
      FOREIGN KEY (\`acceptedBy\`) REFERENCES \`users\`(\`id\`)
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseRecommendationAssignments\`
      ADD CONSTRAINT \`FK_37c45bead6630783c89dd545525\`
      FOREIGN KEY (\`declinedBy\`) REFERENCES \`users\`(\`id\`)
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalations\`
      MODIFY \`type\` enum ('UNACCEPTED', 'OVERDUE', 'DECLINED') NOT NULL
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalationNotifications\`
      MODIFY \`event\` enum (
        'ACCEPTANCE_REMINDER',
        'ACCEPTANCE_OVERDUE',
        'ESCALATION_CREATED',
        'IMPLEMENTATION_OVERDUE',
        'ASSIGNMENT_CREATED',
        'COMPLETION_SUBMITTED',
        'COMPLETION_RETURNED',
        'COMPLETION_VERIFIED',
        'ESCALATION_REASSIGNED',
        'ASSIGNMENT_DECLINED',
        'DECLINED_ASSIGNMENT_ESCALATED'
      ) NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalationNotifications\`
      MODIFY \`event\` enum (
        'ACCEPTANCE_REMINDER',
        'ACCEPTANCE_OVERDUE',
        'ESCALATION_CREATED',
        'IMPLEMENTATION_OVERDUE',
        'ASSIGNMENT_CREATED',
        'COMPLETION_SUBMITTED',
        'COMPLETION_RETURNED',
        'COMPLETION_VERIFIED',
        'ESCALATION_REASSIGNED'
      ) NOT NULL
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalations\`
      MODIFY \`type\` enum ('UNACCEPTED', 'OVERDUE') NOT NULL
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseRecommendationAssignments\`
      DROP FOREIGN KEY \`FK_37c45bead6630783c89dd545525\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseRecommendationAssignments\`
      DROP FOREIGN KEY \`FK_09aea3169e04b9e15d4ee3a5672\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseRecommendationAssignments\`
      DROP COLUMN \`declinedBy\`,
      DROP COLUMN \`acceptedAt\`,
      DROP COLUMN \`acceptedBy\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseRecommendationAssignments\`
      DROP COLUMN \`declinedAt\`
    `);
  }
}
