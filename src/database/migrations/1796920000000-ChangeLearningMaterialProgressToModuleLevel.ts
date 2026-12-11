
import {
  MigrationInterface,
  QueryRunner,
  TableColumn,
  TableForeignKey,
  TableIndex,
} from 'typeorm';

export class ChangeLearningMaterialProgressToModuleLevel1796920000000
  implements MigrationInterface
{
  private readonly tableName = 'learningMaterialProgress';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable(this.tableName);

    if (!table) {
      throw new Error(`Table ${this.tableName} does not exist.`);
    }

    const oldColumn = table.findColumnByName('sectionProgressId');
    const newColumn = table.findColumnByName('progressId');

    if (newColumn && !oldColumn) {
      throw new Error(
        'The progressId column already exists. Verify whether this migration was partially applied.',
      );
    }

    if (!oldColumn) {
      throw new Error(
        'Expected sectionProgressId column was not found.',
      );
    }

    if (newColumn) {
      throw new Error(
        'Both sectionProgressId and progressId exist. Manual inspection is required.',
      );
    }

    // Ensure every existing section progress record can be mapped.
    const unmappedRecords = await queryRunner.query(`
      SELECT COUNT(*) AS total
      FROM learningmaterialprogress lmp
      LEFT JOIN sectionprogress sp
        ON sp.id = lmp.sectionProgressId
      WHERE sp.id IS NULL
    `);

    if (Number(unmappedRecords[0].total) > 0) {
      throw new Error(
        'Some learning material progress records have no matching section progress. Migration stopped.',
      );
    }

    // Prevent collisions when several sections belong to the same module.
    const duplicateRecords = await queryRunner.query(`
      SELECT
        sp.progressId,
        lmp.learningMaterialId,
        COUNT(*) AS total
      FROM learningmaterialprogress lmp
      INNER JOIN sectionprogress sp
        ON sp.id = lmp.sectionProgressId
      GROUP BY sp.progressId, lmp.learningMaterialId
      HAVING COUNT(*) > 1
    `);

    if (duplicateRecords.length > 0) {
      throw new Error(
        'Duplicate material progress records would result from module-level migration. Resolve duplicates before proceeding.',
      );
    }

    // Remove the old foreign key before changing its referenced values.
    const oldForeignKey = table.foreignKeys.find(
      (foreignKey) =>
        foreignKey.name === 'FK_material_progress_section',
    );

    if (oldForeignKey) {
      await queryRunner.dropForeignKey(
        this.tableName,
        oldForeignKey,
      );
    }

    // Remove indexes involving the old sectionProgressId column.
    const oldIndexes = table.indices.filter(
      (index) =>
        index.columnNames.includes('sectionProgressId'),
    );

    for (const index of oldIndexes) {
      await queryRunner.dropIndex(this.tableName, index);
    }

    // Convert SectionProgress IDs into their parent Progress IDs.
    await queryRunner.query(`
      UPDATE learningmaterialprogress lmp
      INNER JOIN sectionprogress sp
        ON sp.id = lmp.sectionProgressId
      SET lmp.sectionProgressId = sp.progressId
    `);

    // Rename the now-converted column.
    await queryRunner.renameColumn(
      this.tableName,
      'sectionProgressId',
      new TableColumn({
        name: 'progressId',
        type: 'varchar',
        length: '36',
        isNullable: false,
      }),
    );

    await queryRunner.createIndex(
      this.tableName,
      new TableIndex({
        name: 'UQ_material_progress_progress_material',
        columnNames: ['progressId', 'learningMaterialId'],
        isUnique: true,
      }),
    );

    await queryRunner.createIndex(
      this.tableName,
      new TableIndex({
        name: 'IDX_material_progress_progress',
        columnNames: ['progressId'],
      }),
    );

    await queryRunner.createForeignKey(
      this.tableName,
      new TableForeignKey({
        name: 'FK_material_progress_progress',
        columnNames: ['progressId'],
        referencedTableName: 'learningprogress',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable(this.tableName);

    if (!table) {
      throw new Error(`Table ${this.tableName} does not exist.`);
    }

    const progressColumn = table.findColumnByName('progressId');

    if (!progressColumn) {
      throw new Error(
        'Expected progressId column was not found.',
      );
    }

    // Progress IDs cannot reliably be converted back into the original
    // SectionProgress IDs once records have been created.
    const records = await queryRunner.query(`
      SELECT COUNT(*) AS total
      FROM learningmaterialprogress
    `);

    if (Number(records[0].total) > 0) {
      throw new Error(
        'Cannot safely reverse this migration because learning material progress records exist.',
      );
    }

    const progressForeignKey = table.foreignKeys.find(
      (foreignKey) =>
        foreignKey.name === 'FK_material_progress_progress',
    );

    if (progressForeignKey) {
      await queryRunner.dropForeignKey(
        this.tableName,
        progressForeignKey,
      );
    }

    const progressIndexes = table.indices.filter(
      (index) => index.columnNames.includes('progressId'),
    );

    for (const index of progressIndexes) {
      await queryRunner.dropIndex(this.tableName, index);
    }

    await queryRunner.renameColumn(
      this.tableName,
      'progressId',
      new TableColumn({
        name: 'sectionProgressId',
        type: 'varchar',
        length: '36',
        isNullable: false,
      }),
    );

    await queryRunner.createIndex(
      this.tableName,
      new TableIndex({
        name: 'UQ_material_progress_section_material',
        columnNames: ['sectionProgressId', 'learningMaterialId'],
        isUnique: true,
      }),
    );

    await queryRunner.createIndex(
      this.tableName,
      new TableIndex({
        name: 'IDX_material_progress_section',
        columnNames: ['sectionProgressId'],
      }),
    );

    await queryRunner.createForeignKey(
      this.tableName,
      new TableForeignKey({
        name: 'FK_material_progress_section',
        columnNames: ['sectionProgressId'],
        referencedTableName: 'sectionprogress',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    );
  }
}
