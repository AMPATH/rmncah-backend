
import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableForeignKey,
  TableIndex,
} from 'typeorm';

export class CreateFacilityTrainingNeeds1796900000000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Facility Training Needs Assessments
    await queryRunner.createTable(
      new Table({
        name: 'facilityTrainingNeedsAssessments',
        columns: [
          {
            name: 'id',
            type: 'varchar',
            length: '36',
            isPrimary: true,
            isNullable: false,
          },
          {
            name: 'facilityAssessmentId',
            type: 'varchar',
            length: '36',
            isNullable: false,
          },
          {
            name: 'preparedBy',
            type: 'varchar',
            length: '36',
            isNullable: false,
          },
          {
            name: 'status',
            type: 'enum',
            enum: ['DRAFT', 'SUBMITTED'],
            default: "'DRAFT'",
            isNullable: false,
          },
          {
            name: 'submittedBy',
            type: 'varchar',
            length: '36',
            isNullable: true,
          },
          {
            name: 'submittedAt',
            type: 'datetime',
            precision: 6,
            isNullable: true,
          },
          {
            name: 'createdAt',
            type: 'datetime',
            precision: 6,
            default: 'CURRENT_TIMESTAMP(6)',
            isNullable: false,
          },
          {
            name: 'updatedAt',
            type: 'datetime',
            precision: 6,
            default: 'CURRENT_TIMESTAMP(6)',
            onUpdate: 'CURRENT_TIMESTAMP(6)',
            isNullable: false,
          },
        ],
      }),
    );

    await queryRunner.createIndex(
      'facilityTrainingNeedsAssessments',
      new TableIndex({
        name: 'UQ_facilityTrainingNeedsAssessments_facilityAssessmentId',
        columnNames: ['facilityAssessmentId'],
        isUnique: true,
      }),
    );

    await queryRunner.createIndex(
      'facilityTrainingNeedsAssessments',
      new TableIndex({
        name: 'IDX_facilityTrainingNeedsAssessments_status',
        columnNames: ['status'],
      }),
    );

    await queryRunner.createForeignKey(
      'facilityTrainingNeedsAssessments',
      new TableForeignKey({
        name: 'FK_trainingNeeds_facilityAssessment',
        columnNames: ['facilityAssessmentId'],
        referencedTableName: 'facilityAssessments',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    );

    // 2. Facility Training Needs Items
    await queryRunner.createTable(
      new Table({
        name: 'facilityTrainingNeedItems',
        columns: [
          {
            name: 'id',
            type: 'varchar',
            length: '36',
            isPrimary: true,
            isNullable: false,
          },
          {
            name: 'trainingNeedsAssessmentId',
            type: 'varchar',
            length: '36',
            isNullable: false,
          },
          {
            name: 'recommendationId',
            type: 'varchar',
            length: '36',
            isNullable: false,
          },
          {
            name: 'classification',
            type: 'enum',
            enum: ['TRAINING', 'NON_TRAINING'],
            isNullable: true,
          },
          {
            name: 'justification',
            type: 'text',
            isNullable: true,
          },
          {
            name: 'targetCadres',
            type: 'json',
            isNullable: true,
          },
          {
            name: 'competencies',
            type: 'json',
            isNullable: true,
          },
          {
            name: 'learningObjectives',
            type: 'json',
            isNullable: true,
          },
          {
            name: 'interventionDetails',
            type: 'text',
            isNullable: true,
          },
          {
            name: 'createdAt',
            type: 'datetime',
            precision: 6,
            default: 'CURRENT_TIMESTAMP(6)',
            isNullable: false,
          },
          {
            name: 'updatedAt',
            type: 'datetime',
            precision: 6,
            default: 'CURRENT_TIMESTAMP(6)',
            onUpdate: 'CURRENT_TIMESTAMP(6)',
            isNullable: false,
          },
        ],
      }),
    );

    await queryRunner.createIndex(
      'facilityTrainingNeedItems',
      new TableIndex({
        name: 'UQ_training_need_item_assessment_recommendation',
        columnNames: ['trainingNeedsAssessmentId', 'recommendationId'],
        isUnique: true,
      }),
    );

    await queryRunner.createIndex(
      'facilityTrainingNeedItems',
      new TableIndex({
        name: 'IDX_facilityTrainingNeedItems_recommendationId',
        columnNames: ['recommendationId'],
      }),
    );

    await queryRunner.createIndex(
      'facilityTrainingNeedItems',
      new TableIndex({
        name: 'IDX_facilityTrainingNeedItems_classification',
        columnNames: ['classification'],
      }),
    );

    await queryRunner.createForeignKey(
      'facilityTrainingNeedItems',
      new TableForeignKey({
        name: 'FK_trainingNeedItems_assessment',
        columnNames: ['trainingNeedsAssessmentId'],
        referencedTableName: 'facilityTrainingNeedsAssessments',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    );

    await queryRunner.createForeignKey(
      'facilityTrainingNeedItems',
      new TableForeignKey({
        name: 'FK_trainingNeedItems_recommendation',
        columnNames: ['recommendationId'],
       referencedTableName: 'assessmentRecommendations',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    );

    // 3. Facility Training Needs Module Links
    await queryRunner.createTable(
      new Table({
        name: 'facilityTrainingNeedModules',
        columns: [
          {
            name: 'id',
            type: 'varchar',
            length: '36',
            isPrimary: true,
            isNullable: false,
          },
          {
            name: 'trainingNeedItemId',
            type: 'varchar',
            length: '36',
            isNullable: false,
          },
          {
            name: 'trainingModuleId',
            type: 'varchar',
            length: '36',
            isNullable: false,
          },
          {
            name: 'createdAt',
            type: 'datetime',
            precision: 6,
            default: 'CURRENT_TIMESTAMP(6)',
            isNullable: false,
          },
        ],
      }),
    );

    await queryRunner.createIndex(
      'facilityTrainingNeedModules',
      new TableIndex({
        name: 'UQ_training_need_module_item_module',
        columnNames: ['trainingNeedItemId', 'trainingModuleId'],
        isUnique: true,
      }),
    );

    await queryRunner.createIndex(
      'facilityTrainingNeedModules',
      new TableIndex({
        name: 'IDX_facilityTrainingNeedModules_trainingModuleId',
        columnNames: ['trainingModuleId'],
      }),
    );

    await queryRunner.createForeignKey(
      'facilityTrainingNeedModules',
      new TableForeignKey({
        name: 'FK_trainingNeedModules_item',
        columnNames: ['trainingNeedItemId'],
        referencedTableName: 'facilityTrainingNeedItems',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    );

    await queryRunner.createForeignKey(
      'facilityTrainingNeedModules',
      new TableForeignKey({
        name: 'FK_trainingNeedModules_trainingModule',
        columnNames: ['trainingModuleId'],
         referencedTableName: 'training_modules',
        referencedColumnNames: ['id'],
        onDelete: 'RESTRICT',
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('facilityTrainingNeedModules', true);
    await queryRunner.dropTable('facilityTrainingNeedItems', true);
    await queryRunner.dropTable('facilityTrainingNeedsAssessments', true);
  }
}
