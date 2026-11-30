import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRecommendationWorkflowTables1795680935133 implements MigrationInterface {
  name = 'AddRecommendationWorkflowTables1795680935133';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`recommendationActivities\` (
        \`id\` varchar(36) NOT NULL,
        \`assignmentId\` varchar(36) NOT NULL,
        \`activityDate\` date NOT NULL,
        \`description\` text NOT NULL,
        \`progressPercentage\` tinyint UNSIGNED NULL,
        \`createdBy\` varchar(36) NOT NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        INDEX \`IDX_recommendationActivities_createdBy\` (\`createdBy\`),
        INDEX \`IDX_recommendationActivities_assignmentId\` (\`assignmentId\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`recommendationCompletionSubmissions\` (
        \`id\` varchar(36) NOT NULL,
        \`assignmentId\` varchar(36) NOT NULL,
        \`completionSummary\` text NOT NULL,
        \`status\` enum ('PENDING', 'VERIFIED', 'RETURNED') NOT NULL DEFAULT 'PENDING',
        \`submittedBy\` varchar(36) NOT NULL,
        \`submittedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`reviewedBy\` varchar(36) NULL,
        \`reviewedAt\` datetime NULL,
        \`reviewRemarks\` text NULL,
        INDEX \`IDX_recommendationCompletionSubmissions_reviewedBy\` (\`reviewedBy\`),
        INDEX \`IDX_recommendationCompletionSubmissions_submittedBy\` (\`submittedBy\`),
        INDEX \`IDX_recommendationCompletionSubmissions_status\` (\`status\`),
        INDEX \`IDX_recommendationCompletionSubmissions_assignmentId\` (\`assignmentId\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`recommendationEscalations\` (
        \`id\` varchar(36) NOT NULL,
        \`assignmentId\` varchar(36) NOT NULL,
        \`type\` enum ('UNACCEPTED', 'OVERDUE') NOT NULL,
        \`status\` enum ('OPEN', 'RESOLVED', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
        \`escalatedAt\` datetime NOT NULL,
        \`assignedCoordinatorUserId\` varchar(36) NULL,
        \`coordinatorRoleAssignmentId\` varchar(36) NULL,
        \`resolvedAt\` datetime NULL,
        \`resolvedBy\` varchar(36) NULL,
        \`resolutionReason\` text NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX \`IDX_recommendationEscalations_coordinator\` (\`assignedCoordinatorUserId\`),
        INDEX \`IDX_recommendationEscalations_status\` (\`status\`),
        UNIQUE INDEX \`UQ_recommendationEscalations_assignment_type\` (\`assignmentId\`, \`type\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`recommendationEscalationNotifications\` (
        \`id\` varchar(36) NOT NULL,
        \`assignmentId\` varchar(36) NOT NULL,
        \`escalationId\` varchar(36) NULL,
        \`event\` enum (
          'ACCEPTANCE_REMINDER',
          'ACCEPTANCE_OVERDUE',
          'ESCALATION_CREATED',
          'IMPLEMENTATION_OVERDUE',
          'ASSIGNMENT_CREATED',
          'COMPLETION_SUBMITTED',
          'COMPLETION_RETURNED',
          'COMPLETION_VERIFIED',
          'ESCALATION_REASSIGNED'
        ) NOT NULL,
        \`referenceId\` varchar(36) NOT NULL DEFAULT 'GENERAL',
        \`recipientUserId\` varchar(36) NULL,
        \`recipientEmail\` varchar(255) NOT NULL,
        \`status\` enum ('PENDING', 'PROCESSING', 'SENT', 'FAILED') NOT NULL DEFAULT 'PENDING',
        \`claimToken\` varchar(36) NULL,
        \`claimExpiresAt\` datetime NULL,
        \`sentAt\` datetime NULL,
        \`errorMessage\` text NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX \`IDX_recommendationEscalationNotifications_status\` (\`status\`),
        UNIQUE INDEX \`UQ_recEscNotif_assignment_event_recipient_ref\` (
          \`assignmentId\`,
          \`event\`,
          \`recipientEmail\`,
          \`referenceId\`
        ),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseRecommendationAssignments\`
      CHANGE \`status\` \`status\`
      enum (
        'PENDING_ACCEPTANCE',
        'ACTIVE',
        'DECLINED',
        'SUPERSEDED',
        'CANCELLED',
        'COMPLETED'
      ) NOT NULL DEFAULT 'PENDING_ACCEPTANCE'
    `);

    // Enforce exactly one organisation target matching targetLevel.
    await queryRunner.query(`
      ALTER TABLE \`caseRecommendationAssignments\`
      ADD CONSTRAINT \`CHK_caseRecommendationAssignments_exactlyOneTarget\`
      CHECK (
        (
          \`targetLevel\` = 'COUNTY'
          AND \`countyId\` IS NOT NULL
          AND \`subCountyId\` IS NULL
          AND \`facilityId\` IS NULL
          AND \`communityUnitId\` IS NULL
        )
        OR
        (
          \`targetLevel\` = 'SUB_COUNTY'
          AND \`countyId\` IS NULL
          AND \`subCountyId\` IS NOT NULL
          AND \`facilityId\` IS NULL
          AND \`communityUnitId\` IS NULL
        )
        OR
        (
          \`targetLevel\` = 'FACILITY'
          AND \`countyId\` IS NULL
          AND \`subCountyId\` IS NULL
          AND \`facilityId\` IS NOT NULL
          AND \`communityUnitId\` IS NULL
        )
        OR
        (
          \`targetLevel\` = 'COMMUNITY'
          AND \`countyId\` IS NULL
          AND \`subCountyId\` IS NULL
          AND \`facilityId\` IS NULL
          AND \`communityUnitId\` IS NOT NULL
        )
      )
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationActivities\`
      ADD CONSTRAINT \`FK_3d225c01ebab1d7643443839d39\`
      FOREIGN KEY (\`assignmentId\`)
      REFERENCES \`caseRecommendationAssignments\`(\`id\`)
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationActivities\`
      ADD CONSTRAINT \`FK_00b8d52501d12d12dc1761ed35c\`
      FOREIGN KEY (\`createdBy\`)
      REFERENCES \`users\`(\`id\`)
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationCompletionSubmissions\`
      ADD CONSTRAINT \`FK_08538b6ac40cacb38b50b717e52\`
      FOREIGN KEY (\`assignmentId\`)
      REFERENCES \`caseRecommendationAssignments\`(\`id\`)
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationCompletionSubmissions\`
      ADD CONSTRAINT \`FK_06bc9e2443fecefbcf8d0c81641\`
      FOREIGN KEY (\`submittedBy\`)
      REFERENCES \`users\`(\`id\`)
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationCompletionSubmissions\`
      ADD CONSTRAINT \`FK_9d805db66601f3bac750359457f\`
      FOREIGN KEY (\`reviewedBy\`)
      REFERENCES \`users\`(\`id\`)
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalations\`
      ADD CONSTRAINT \`FK_569809fd91fbd43cd00d222b477\`
      FOREIGN KEY (\`assignmentId\`)
      REFERENCES \`caseRecommendationAssignments\`(\`id\`)
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalations\`
      ADD CONSTRAINT \`FK_818b0448de920049de8c3b56599\`
      FOREIGN KEY (\`assignedCoordinatorUserId\`)
      REFERENCES \`users\`(\`id\`)
      ON DELETE SET NULL ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalations\`
      ADD CONSTRAINT \`FK_1c44cb95e37126851c110fb73a3\`
      FOREIGN KEY (\`coordinatorRoleAssignmentId\`)
      REFERENCES \`userRoleAssignments\`(\`id\`)
      ON DELETE SET NULL ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalations\`
      ADD CONSTRAINT \`FK_7877d9da27469a0cb27f2f5a914\`
      FOREIGN KEY (\`resolvedBy\`)
      REFERENCES \`users\`(\`id\`)
      ON DELETE SET NULL ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalationNotifications\`
      ADD CONSTRAINT \`FK_8a77712890ad1b73efe177dda97\`
      FOREIGN KEY (\`assignmentId\`)
      REFERENCES \`caseRecommendationAssignments\`(\`id\`)
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalationNotifications\`
      ADD CONSTRAINT \`FK_ce0018099b7c9de03c40594454d\`
      FOREIGN KEY (\`escalationId\`)
      REFERENCES \`recommendationEscalations\`(\`id\`)
      ON DELETE SET NULL ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalationNotifications\`
      ADD CONSTRAINT \`FK_138d90b73dd8e5817d25459e1c5\`
      FOREIGN KEY (\`recipientUserId\`)
      REFERENCES \`users\`(\`id\`)
      ON DELETE SET NULL ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalationNotifications\`
      DROP FOREIGN KEY \`FK_138d90b73dd8e5817d25459e1c5\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalationNotifications\`
      DROP FOREIGN KEY \`FK_ce0018099b7c9de03c40594454d\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalationNotifications\`
      DROP FOREIGN KEY \`FK_8a77712890ad1b73efe177dda97\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalations\`
      DROP FOREIGN KEY \`FK_7877d9da27469a0cb27f2f5a914\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalations\`
      DROP FOREIGN KEY \`FK_1c44cb95e37126851c110fb73a3\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalations\`
      DROP FOREIGN KEY \`FK_818b0448de920049de8c3b56599\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationEscalations\`
      DROP FOREIGN KEY \`FK_569809fd91fbd43cd00d222b477\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationCompletionSubmissions\`
      DROP FOREIGN KEY \`FK_9d805db66601f3bac750359457f\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationCompletionSubmissions\`
      DROP FOREIGN KEY \`FK_06bc9e2443fecefbcf8d0c81641\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationCompletionSubmissions\`
      DROP FOREIGN KEY \`FK_08538b6ac40cacb38b50b717e52\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationActivities\`
      DROP FOREIGN KEY \`FK_00b8d52501d12d12dc1761ed35c\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationActivities\`
      DROP FOREIGN KEY \`FK_3d225c01ebab1d7643443839d39\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseRecommendationAssignments\`
      DROP CHECK \`CHK_caseRecommendationAssignments_exactlyOneTarget\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseRecommendationAssignments\`
      CHANGE \`status\` \`status\`
      enum (
        'PENDING_ACCEPTANCE',
        'ACTIVE',
        'DECLINED',
        'SUPERSEDED',
        'CANCELLED'
      ) NOT NULL DEFAULT 'PENDING_ACCEPTANCE'
    `);

    await queryRunner.query(`
      DROP INDEX \`UQ_recEscNotif_assignment_event_recipient_ref\`
      ON \`recommendationEscalationNotifications\`
    `);

    await queryRunner.query(`
      DROP INDEX \`IDX_recommendationEscalationNotifications_status\`
      ON \`recommendationEscalationNotifications\`
    `);

    await queryRunner.query(`
      DROP TABLE \`recommendationEscalationNotifications\`
    `);

    await queryRunner.query(`
      DROP INDEX \`UQ_recommendationEscalations_assignment_type\`
      ON \`recommendationEscalations\`
    `);

    await queryRunner.query(`
      DROP INDEX \`IDX_recommendationEscalations_status\`
      ON \`recommendationEscalations\`
    `);

    await queryRunner.query(`
      DROP INDEX \`IDX_recommendationEscalations_coordinator\`
      ON \`recommendationEscalations\`
    `);

    await queryRunner.query(`
      DROP TABLE \`recommendationEscalations\`
    `);

    await queryRunner.query(`
      DROP INDEX \`IDX_recommendationCompletionSubmissions_assignmentId\`
      ON \`recommendationCompletionSubmissions\`
    `);

    await queryRunner.query(`
      DROP INDEX \`IDX_recommendationCompletionSubmissions_status\`
      ON \`recommendationCompletionSubmissions\`
    `);

    await queryRunner.query(`
      DROP INDEX \`IDX_recommendationCompletionSubmissions_submittedBy\`
      ON \`recommendationCompletionSubmissions\`
    `);

    await queryRunner.query(`
      DROP INDEX \`IDX_recommendationCompletionSubmissions_reviewedBy\`
      ON \`recommendationCompletionSubmissions\`
    `);

    await queryRunner.query(`
      DROP TABLE \`recommendationCompletionSubmissions\`
    `);

    await queryRunner.query(`
      DROP INDEX \`IDX_recommendationActivities_assignmentId\`
      ON \`recommendationActivities\`
    `);

    await queryRunner.query(`
      DROP INDEX \`IDX_recommendationActivities_createdBy\`
      ON \`recommendationActivities\`
    `);

    await queryRunner.query(`
      DROP TABLE \`recommendationActivities\`
    `);
  }
}
