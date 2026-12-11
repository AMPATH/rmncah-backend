
import {
  MigrationInterface,
  QueryRunner,
  TableColumn,
  TableForeignKey,
  TableIndex,
} from 'typeorm';

export class ChangeLearningMaterialsToModuleLevel1796921000000
  implements MigrationInterface
{
  private readonly tableName = 'learning_materials';

  private readonly oldColumnName = 'moduleSectionId';

  private readonly newColumnName = 'trainingModuleId';

  private readonly oldIndexName =
    'IDX_385042f10f67422a316c852ef5';

  private readonly oldForeignKeyName =
    'FK_385042f10f67422a316c852ef5c';

  private readonly newIndexName =
    'IDX_learning_materials_trainingModuleId';

  private readonly newForeignKeyName =
    'FK_learning_materials_training_module';

  async up(queryRunner: QueryRunner): Promise<void> {
    let table = await queryRunner.getTable(this.tableName);

    if (!table) {
      throw new Error(
        `Table ${this.tableName} does not exist.`,
      );
    }

    const oldColumn = table.findColumnByName(
      this.oldColumnName,
    );

    const newColumn = table.findColumnByName(
      this.newColumnName,
    );

    // Prevent running against an unexpected or partially migrated schema.
    if (!oldColumn || newColumn) {
      throw new Error(
        `Unexpected schema state in ${this.tableName}. ` +
          `Expected ${this.oldColumnName} to exist and ` +
          `${this.newColumnName} not to exist.`,
      );
    }

    // Validate that every material has a valid section and module.
    const invalidMaterials = await queryRunner.query(`
      SELECT
        lm.id,
        lm.moduleSectionId
      FROM ${this.tableName} lm
      LEFT JOIN module_sections ms
        ON ms.id = lm.moduleSectionId
      LEFT JOIN training_modules tm
        ON tm.id = ms.trainingModuleId
      WHERE
        ms.id IS NULL
        OR ms.trainingModuleId IS NULL
        OR tm.id IS NULL
    `);

    if (invalidMaterials.length > 0) {
      throw new Error(
        `Cannot migrate learning materials: ` +
          `${invalidMaterials.length} material(s) have an invalid ` +
          `section or training module reference.`,
      );
    }

    // Add the new module-level relationship temporarily as nullable.
    await queryRunner.addColumn(
      this.tableName,
      new TableColumn({
        name: this.newColumnName,
        type: 'varchar',
        length: '36',
        isNullable: true,
      }),
    );

    // Populate the new relationship using the existing section relationship.
    await queryRunner.query(`
      UPDATE ${this.tableName} lm
      INNER JOIN module_sections ms
        ON ms.id = lm.moduleSectionId
      SET lm.trainingModuleId = ms.trainingModuleId
    `);

    // Verify that every material was successfully assigned to a module.
    const invalidModuleAssignments = await queryRunner.query(`
      SELECT lm.id
      FROM ${this.tableName} lm
      LEFT JOIN training_modules tm
        ON tm.id = lm.trainingModuleId
      WHERE
        lm.trainingModuleId IS NULL
        OR tm.id IS NULL
    `);

    if (invalidModuleAssignments.length > 0) {
      throw new Error(
        `Cannot migrate learning materials: ` +
          `${invalidModuleAssignments.length} material(s) ` +
          `could not be assigned to a valid training module.`,
      );
    }

    // Make the new relationship mandatory.
    table = await queryRunner.getTable(this.tableName);

    if (!table) {
      throw new Error(
        `Table ${this.tableName} could not be reloaded.`,
      );
    }

    const currentNewColumn = table.findColumnByName(
      this.newColumnName,
    );

    if (!currentNewColumn) {
      throw new Error(
        `Column ${this.newColumnName} was not created.`,
      );
    }

    await queryRunner.changeColumn(
      this.tableName,
      currentNewColumn,
      new TableColumn({
        name: this.newColumnName,
        type: 'varchar',
        length: '36',
        isNullable: false,
      }),
    );

    // Reload table metadata before removing the old relationship.
    table = await queryRunner.getTable(this.tableName);

    if (!table) {
      throw new Error(
        `Table ${this.tableName} could not be reloaded.`,
      );
    }

    // Drop every foreign key that references moduleSectionId.
    const oldForeignKeys = table.foreignKeys.filter(
      (foreignKey) =>
        foreignKey.columnNames.includes(this.oldColumnName),
    );

    for (const foreignKey of oldForeignKeys) {
      await queryRunner.dropForeignKey(
        this.tableName,
        foreignKey,
      );
    }

    // Reload metadata after dropping foreign keys.
    table = await queryRunner.getTable(this.tableName);

    if (!table) {
      throw new Error(
        `Table ${this.tableName} could not be reloaded.`,
      );
    }

    // Drop every non-primary index involving moduleSectionId.
    const oldIndexes = table.indices.filter(
      (index) =>
        index.columnNames.includes(this.oldColumnName) &&
      index.name !== 'PRIMARY'
    );

    for (const index of oldIndexes) {
      await queryRunner.dropIndex(
        this.tableName,
        index,
      );
    }

    // Create the module-level index.
    await queryRunner.createIndex(
      this.tableName,
      new TableIndex({
        name: this.newIndexName,
        columnNames: [this.newColumnName],
      }),
    );

    // Create the module-level foreign key.
    await queryRunner.createForeignKey(
      this.tableName,
      new TableForeignKey({
        name: this.newForeignKeyName,
        columnNames: [this.newColumnName],
        referencedTableName: 'training_modules',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    );

    // Remove the old section-level relationship.
    await queryRunner.dropColumn(
      this.tableName,
      this.oldColumnName,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    let table = await queryRunner.getTable(this.tableName);

    if (!table) {
      throw new Error(
        `Table ${this.tableName} does not exist.`,
      );
    }

    const oldColumn = table.findColumnByName(
      this.oldColumnName,
    );

    const newColumn = table.findColumnByName(
      this.newColumnName,
    );

    if (oldColumn || !newColumn) {
      throw new Error(
        `Unexpected schema state in ${this.tableName}. ` +
          `Expected ${this.newColumnName} to exist and ` +
          `${this.oldColumnName} not to exist.`,
      );
    }

    // Existing module assignments cannot be converted back to their
    // original section assignments reliably.
    const [{ total }] = await queryRunner.query(`
      SELECT COUNT(*) AS total
      FROM ${this.tableName}
    `);

    if (Number(total) > 0) {
      throw new Error(
        'Cannot roll back the learning materials migration because ' +
          'learning materials exist. Their original section assignments ' +
          'cannot be reconstructed safely.',
      );
    }

    // Remove the new module-level foreign key.
    const newForeignKeys = table.foreignKeys.filter(
      (foreignKey) =>
        foreignKey.columnNames.includes(this.newColumnName),
    );

    for (const foreignKey of newForeignKeys) {
      await queryRunner.dropForeignKey(
        this.tableName,
        foreignKey,
      );
    }

    // Reload metadata before removing indexes.
    table = await queryRunner.getTable(this.tableName);

    if (!table) {
      throw new Error(
        `Table ${this.tableName} could not be reloaded.`,
      );
    }

    const newIndexes = table.indices.filter(
      (index) =>
        index.columnNames.includes(this.newColumnName) &&
        index.name !== 'PRIMARY',
    );

    for (const index of newIndexes) {
      await queryRunner.dropIndex(
        this.tableName,
        index,
      );
    }

    // Remove the module-level column.
    await queryRunner.dropColumn(
      this.tableName,
      this.newColumnName,
    );

    // Restore the original section-level column.
    await queryRunner.addColumn(
      this.tableName,
      new TableColumn({
        name: this.oldColumnName,
        type: 'varchar',
        length: '36',
        isNullable: false,
      }),
    );

    // Restore the original index.
    await queryRunner.createIndex(
      this.tableName,
      new TableIndex({
        name: this.oldIndexName,
        columnNames: [this.oldColumnName],
      }),
    );

    // Restore the original section-level foreign key.
    await queryRunner.createForeignKey(
      this.tableName,
      new TableForeignKey({
        name: this.oldForeignKeyName,
        columnNames: [this.oldColumnName],
        referencedTableName: 'module_sections',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      }),
    );
  }
}
