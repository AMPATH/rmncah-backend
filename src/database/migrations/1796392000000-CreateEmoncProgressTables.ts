
import { MigrationInterface, QueryRunner, Table, TableForeignKey, TableIndex } from 'typeorm';
export class CreateEmoncProgressTables1796392000000
  implements MigrationInterface 
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Overall mentee learning progress
    await queryRunner.createTable(
      new Table({
        name: 'learningProgress',
        columns: [
          {
            name: 'id',
            type: 'varchar',
            length: '36',
            isPrimary: true,
          },
          {
            name: 'menteeId',
            type: 'varchar',
            length: '36',
          },
          {
            name: 'assignmentId',
            type: 'varchar',
            length: '36',
          },
          {
            name: 'progressPercentage',
            type: 'int',
            default: 0,
          },
          {
            name: 'status',
            type: 'enum',
            enum: ['not_started', 'in_progress', 'completed'],
            default: "'not_started'",
          },
          {
            name: 'startedAt',
            type: 'datetime',
            isNullable: true,
          },
          {
            name: 'completedAt',
            type: 'datetime',
            isNullable: true,
          },
          {
            name: 'createdAt',
            type: 'datetime',
            default: 'CURRENT_TIMESTAMP',
          },
          {
            name: 'updatedAt',
            type: 'datetime',
            default: 'CURRENT_TIMESTAMP',
            onUpdate: 'CURRENT_TIMESTAMP',
          },
        ],
      }),
      true,
    );

    await queryRunner.createIndex(
      'learningProgress',
      new TableIndex({
        name: 'UQ_progress_mentee_assignment',
        columnNames: ['menteeId', 'assignmentId'],
        isUnique: true,
      }),
    );

    await queryRunner.createIndex(
      'learningProgress',
      new TableIndex({
        name: 'IDX_progress_mentee',
        columnNames: ['menteeId'],
      }),
    );

    await queryRunner.createIndex(
      'learningProgress',
      new TableIndex({
        name: 'IDX_progress_assignment',
        columnNames: ['assignmentId'],
      }),
    );

    await queryRunner.createForeignKeys('learningProgress', [
      new TableForeignKey({
        name: 'FK_progress_mentee',
        columnNames: ['menteeId'],
        referencedTableName: 'users',
        referencedColumnNames: ['id'],
        onDelete: 'RESTRICT',
      }),
      new TableForeignKey({
        name: 'FK_progress_assignment',
        columnNames: ['assignmentId'],
        referencedTableName: 'cohort_module_assignments',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    ]);

    // 2. Section-level progress
    await queryRunner.createTable(
      new Table({
        name: 'sectionProgress',
        columns: [
          {
            name: 'id',
            type: 'varchar',
            length: '36',
            isPrimary: true,
          },
          {
            name: 'progressId',
            type: 'varchar',
            length: '36',
          },
          {
            name: 'moduleSectionId',
            type: 'varchar',
            length: '36',
          },
          {
            name: 'status',
            type: 'enum',
            enum: ['NOT STARTED', 'IN_PROGRESS', 'COMPLETED'],
            default: "'NOT STARTED'",
          },
          {
            name: 'startedAt',
            type: 'datetime',
            isNullable: true,
          },
          {
            name: 'completedAt',
            type: 'datetime',
            isNullable: true,
          },
          {
            name: 'createdAt',
            type: 'datetime',
            default: 'CURRENT_TIMESTAMP',
          },
          {
            name: 'updatedAt',
            type: 'datetime',
            default: 'CURRENT_TIMESTAMP',
            onUpdate: 'CURRENT_TIMESTAMP',
          },
        ],
      }),
      true,
    );

    await queryRunner.createIndex(
      'sectionProgress',
      new TableIndex({
        name: 'UQ_section_progress_progress_section',
        columnNames: ['progressId', 'moduleSectionId'],
        isUnique: true,
      }),
    );

    await queryRunner.createIndex(
      'sectionProgress',
      new TableIndex({
        name: 'IDX_section_progress_progress',
        columnNames: ['progressId'],
      }),
    );

    await queryRunner.createIndex(
      'sectionProgress',
      new TableIndex({
        name: 'IDX_section_progress_section',
        columnNames: ['moduleSectionId'],
      }),
    );

    await queryRunner.createForeignKeys('sectionProgress', [
      new TableForeignKey({
        name: 'FK_section_progress_progress',
        columnNames: ['progressId'],
        referencedTableName: 'learningProgress',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
      new TableForeignKey({
        name: 'FK_section_progress_module_section',
        columnNames: ['moduleSectionId'],
        referencedTableName: 'module_sections',
        referencedColumnNames: ['id'],
        onDelete: 'RESTRICT',
      }),
    ]);

    // 3. Learning material progress
    await queryRunner.createTable(
      new Table({
        name: 'learningMaterialProgress',
        columns: [
          {
            name: 'id',
            type: 'varchar',
            length: '36',
            isPrimary: true,
          },
          {
            name: 'sectionProgressId',
            type: 'varchar',
            length: '36',
          },
          {
            name: 'learningMaterialId',
            type: 'varchar',
            length: '36',
          },
          {
            name: 'watchedPercentage',
            type: 'decimal',
            precision: 5,
            scale: 2,
            default: 0,
          },
          {
            name: 'durationSeconds',
            type: 'int',
            isNullable: true,
          },
          {
            name: 'lastPositionSeconds',
            type: 'int',
            default: 0,
          },
          {
            name: 'status',
            type: 'enum',
            enum: ['NOT STARTED', 'IN_PROGRESS', 'COMPLETED'],
            default: "'NOT STARTED'",
          },
          {
            name: 'startedAt',
            type: 'datetime',
            isNullable: true,
          },
          {
            name: 'completedAt',
            type: 'datetime',
            isNullable: true,
          },
          {
            name: 'createdAt',
            type: 'datetime',
            default: 'CURRENT_TIMESTAMP',
          },
          {
            name: 'updatedAt',
            type: 'datetime',
            default: 'CURRENT_TIMESTAMP',
            onUpdate: 'CURRENT_TIMESTAMP',
          },
        ],
      }),
      true,
    );

    await queryRunner.createIndex(
      'learningMaterialProgress',
      new TableIndex({
        name: 'UQ_material_progress_section_material',
        columnNames: ['sectionProgressId', 'learningMaterialId'],
        isUnique: true,
      }),
    );

    await queryRunner.createIndex(
      'learningMaterialProgress',
      new TableIndex({
        name: 'IDX_material_progress_section',
        columnNames: ['sectionProgressId'],
      }),
    );

    await queryRunner.createForeignKeys('learningMaterialProgress', [
      new TableForeignKey({
        name: 'FK_material_progress_section',
        columnNames: ['sectionProgressId'],
        referencedTableName: 'sectionProgress',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
      new TableForeignKey({
        name: 'FK_material_progress_material',
        columnNames: ['learningMaterialId'],
        referencedTableName: 'learning_materials',
        referencedColumnNames: ['id'],
        onDelete: 'RESTRICT',
      }),
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('learningMaterialProgress', true);
    await queryRunner.dropTable('sectionProgress', true);
    await queryRunner.dropTable('learningProgress', true);
  }
}
