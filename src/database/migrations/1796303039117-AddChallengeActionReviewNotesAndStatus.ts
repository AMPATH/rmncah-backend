
import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableColumn,
} from 'typeorm';

export class AddChallengeActionReviewNotesAndStatus1796303039117
  implements MigrationInterface
{
  name = 'AddChallengeActionReviewNotesAndStatus1796303039117';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const tableExists = await queryRunner.hasTable(
      'emoncChallengeActions',
    );

    if (!tableExists) {
      await queryRunner.createTable(
        new Table({
          name: 'emoncChallengeActions',
          columns: [
            {
              name: 'id',
              type: 'varchar',
              length: '36',
              isPrimary: true,
              isNullable: false,
            },
            {
              name: 'challengeId',
              type: 'varchar',
              length: '36',
              isNullable: false,
            },
            {
              name: 'assignedToId',
              type: 'varchar',
              length: '36',
              isNullable: false,
            },
            {
              name: 'createdById',
              type: 'varchar',
              length: '36',
              isNullable: false,
            },
            {
              name: 'title',
              type: 'varchar',
              length: '200',
              isNullable: false,
            },
            {
              name: 'description',
              type: 'text',
              isNullable: false,
            },
            {
              name: 'expectedOutcome',
              type: 'text',
              isNullable: true,
            },
            {
              name: 'dueDate',
              type: 'date',
              isNullable: false,
            },
            {
              name: 'status',
              type: 'enum',
              enum: [
                'PENDING',
                'IN_PROGRESS',
                'SUBMITTED_FOR_REVIEW',
                'COMPLETED',
                'CANCELLED',
              ],
              default: "'PENDING'",
              isNullable: false,
            },
            {
              name: 'completionNotes',
              type: 'text',
              isNullable: true,
            },
            {
              name: 'submittedAt',
              type: 'datetime',
              isNullable: true,
            },
            {
              name: 'verifiedById',
              type: 'varchar',
              length: '36',
              isNullable: true,
            },
            {
              name: 'verifiedAt',
              type: 'datetime',
              isNullable: true,
            },
            {
              name: 'createdAt',
              type: 'datetime',
              default: 'CURRENT_TIMESTAMP',
              isNullable: false,
            },
            {
              name: 'updatedAt',
              type: 'datetime',
              default: 'CURRENT_TIMESTAMP',
              onUpdate: 'CURRENT_TIMESTAMP',
              isNullable: false,
            },
          ],
          indices: [
            {
              name: 'IDX_emonc_challenge_actions_challenge',
              columnNames: ['challengeId'],
            },
            {
              name: 'IDX_emonc_challenge_actions_assigned_status',
              columnNames: ['assignedToId', 'status'],
            },
            {
              name: 'IDX_emonc_challenge_actions_due_date',
              columnNames: ['dueDate'],
            },
          ],
          foreignKeys: [
            {
              name: 'FK_emonc_challenge_actions_challenge',
              columnNames: ['challengeId'],
              referencedTableName: 'emoncChallenges',
              referencedColumnNames: ['id'],
              onDelete: 'CASCADE',
            },
            {
              name: 'FK_emonc_challenge_actions_assigned_to',
              columnNames: ['assignedToId'],
              referencedTableName: 'users',
              referencedColumnNames: ['id'],
              onDelete: 'RESTRICT',
            },
            {
              name: 'FK_emonc_challenge_actions_created_by',
              columnNames: ['createdById'],
              referencedTableName: 'users',
              referencedColumnNames: ['id'],
              onDelete: 'RESTRICT',
            },
            {
              name: 'FK_emonc_challenge_actions_verified_by',
              columnNames: ['verifiedById'],
              referencedTableName: 'users',
              referencedColumnNames: ['id'],
              onDelete: 'SET NULL',
            },
          ],
        }),
      );
    }

    const hasReviewNotes = await queryRunner.hasColumn(
      'emoncChallengeActions',
      'reviewNotes',
    );

    if (!hasReviewNotes) {
      await queryRunner.addColumn(
        'emoncChallengeActions',
        new TableColumn({
          name: 'reviewNotes',
          type: 'text',
          isNullable: true,
        }),
      );
    }

    await queryRunner.changeColumn(
      'emoncChallengeActions',
      'status',
      new TableColumn({
        name: 'status',
        type: 'enum',
        enum: [
          'PENDING',
          'IN_PROGRESS',
          'SUBMITTED_FOR_REVIEW',
          'NEEDS_REVISION',
          'COMPLETED',
          'CANCELLED',
        ],
        default: "'PENDING'",
        isNullable: false,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const tableExists = await queryRunner.hasTable(
      'emoncChallengeActions',
    );

    if (!tableExists) {
      return;
    }

    const hasReviewNotes = await queryRunner.hasColumn(
      'emoncChallengeActions',
      'reviewNotes',
    );

    if (hasReviewNotes) {
      await queryRunner.dropColumn(
        'emoncChallengeActions',
        'reviewNotes',
      );
    }

    await queryRunner.changeColumn(
      'emoncChallengeActions',
      'status',
      new TableColumn({
        name: 'status',
        type: 'enum',
        enum: [
          'PENDING',
          'IN_PROGRESS',
          'SUBMITTED_FOR_REVIEW',
          'COMPLETED',
          'CANCELLED',
        ],
        default: "'PENDING'",
        isNullable: false,
      }),
    );
  }
}
