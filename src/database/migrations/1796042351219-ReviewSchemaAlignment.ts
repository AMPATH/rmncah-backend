import { MigrationInterface, QueryRunner } from 'typeorm';

export class ReviewSchemaAlignment1796042351219
  implements MigrationInterface
{
  name = 'ReviewSchemaAlignment1796042351219';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Remove obsolete recommendation review fields.
    await queryRunner.query(`
      ALTER TABLE \`caseRecommendations\`
      DROP COLUMN \`approvedRecommendation\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseRecommendations\`
      DROP COLUMN \`reviewStatus\`
    `);

    // Remove obsolete review checklist flags.
    await queryRunner.query(`
      ALTER TABLE \`caseReviews\`
      DROP COLUMN \`causeReviewed\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseReviews\`
      DROP COLUMN \`contributingFactorsReviewed\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseReviews\`
      DROP COLUMN \`recommendationsReviewed\`
    `);

    // Recommendations are retained but can be deactivated during review.
    await queryRunner.query(`
      ALTER TABLE \`caseRecommendations\`
      ADD \`isActive\` tinyint NOT NULL DEFAULT 1
    `);

    // Replace the obsolete factor review status with active/inactive state.
    await queryRunner.query(`
      ALTER TABLE \`caseContributingFactors\`
      DROP COLUMN \`reviewStatus\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseContributingFactors\`
      ADD \`isActive\` tinyint NOT NULL DEFAULT 1
    `);

    // Remove the obsolete CONFIRMED audit action.
    await queryRunner.query(`
      ALTER TABLE \`caseReviewChanges\`
      CHANGE \`action\` \`action\`
      enum ('CHANGED', 'ADDED', 'REMOVED') NOT NULL
    `);

    // Evidence attached to recommendation completion submissions.
    await queryRunner.query(`
      CREATE TABLE \`recommendationCompletionEvidence\` (
        \`id\` varchar(36) NOT NULL,
        \`submissionId\` varchar(36) NOT NULL,
        \`originalFilename\` varchar(255) NOT NULL,
        \`contentType\` varchar(127) NOT NULL,
        \`sizeBytes\` int UNSIGNED NOT NULL,
        \`objectKey\` varchar(512) NOT NULL,
        \`uploadedBy\` varchar(36) NOT NULL,
        \`uploadedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`UQ_recommendationCompletionEvidence_objectKey\` (\`objectKey\`),
        INDEX \`IDX_recommendationCompletionEvidence_uploadedBy\` (\`uploadedBy\`),
        INDEX \`IDX_recommendationCompletionEvidence_submissionId\` (\`submissionId\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationCompletionEvidence\`
      ADD CONSTRAINT \`FK_ae814baf0347aa61a3bf0936f6b\`
      FOREIGN KEY (\`submissionId\`)
      REFERENCES \`recommendationCompletionSubmissions\`(\`id\`)
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationCompletionEvidence\`
      ADD CONSTRAINT \`FK_493b4028ab65b2ade86096a4605\`
      FOREIGN KEY (\`uploadedBy\`)
      REFERENCES \`users\`(\`id\`)
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Never discard uploaded completion evidence during rollback.
    const evidenceRows: Array<{ count: string }> = await queryRunner.query(
      'SELECT COUNT(*) AS count FROM `recommendationCompletionEvidence`',
    );

    if (Number(evidenceRows[0]?.count ?? 0) > 0) {
      throw new Error(
        'Cannot roll back ReviewSchemaAlignment: recommendation completion evidence exists.',
      );
    }

    await queryRunner.query(`
      ALTER TABLE \`recommendationCompletionEvidence\`
      DROP FOREIGN KEY \`FK_493b4028ab65b2ade86096a4605\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`recommendationCompletionEvidence\`
      DROP FOREIGN KEY \`FK_ae814baf0347aa61a3bf0936f6b\`
    `);

    await queryRunner.query(`
      DROP TABLE \`recommendationCompletionEvidence\`
    `);

    // Restore the legacy audit action enum.
    await queryRunner.query(`
      ALTER TABLE \`caseReviewChanges\`
      CHANGE \`action\` \`action\`
      enum ('CONFIRMED', 'CHANGED', 'ADDED', 'REMOVED') NOT NULL
    `);

    // Restore the previous contributing-factor schema.
    await queryRunner.query(`
      ALTER TABLE \`caseContributingFactors\`
      DROP COLUMN \`isActive\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseContributingFactors\`
      ADD \`reviewStatus\`
      enum ('PENDING', 'CONFIRMED', 'REMOVED')
      NOT NULL DEFAULT 'PENDING'
    `);

    // Restore the previous recommendation schema.
    await queryRunner.query(`
      ALTER TABLE \`caseRecommendations\`
      DROP COLUMN \`isActive\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseRecommendations\`
      ADD \`reviewStatus\`
      enum ('PENDING', 'CONFIRMED', 'EDITED', 'REMOVED')
      NOT NULL DEFAULT 'PENDING'
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseRecommendations\`
      ADD \`approvedRecommendation\` text NULL
    `);

    // Restore the previous review checklist flags.
    await queryRunner.query(`
      ALTER TABLE \`caseReviews\`
      ADD \`causeReviewed\` tinyint NOT NULL DEFAULT 0
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseReviews\`
      ADD \`contributingFactorsReviewed\` tinyint NOT NULL DEFAULT 0
    `);

    await queryRunner.query(`
      ALTER TABLE \`caseReviews\`
      ADD \`recommendationsReviewed\` tinyint NOT NULL DEFAULT 0
    `);
  }
}
