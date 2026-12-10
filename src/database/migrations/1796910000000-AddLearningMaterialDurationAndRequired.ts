import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddLearningMaterialDurationAndRequired1796910000000
  implements MigrationInterface
{
  name = 'AddLearningMaterialDurationAndRequired1796910000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasDurationSeconds = await queryRunner.hasColumn(
      'learning_materials',
      'durationSeconds',
    );

    if (!hasDurationSeconds) {
      await queryRunner.addColumn(
        'learning_materials',
        new TableColumn({
          name: 'durationSeconds',
          type: 'int',
          isNullable: true,
        }),
      );
    }

    const hasIsRequired = await queryRunner.hasColumn(
      'learning_materials',
      'isRequired',
    );

    if (!hasIsRequired) {
      await queryRunner.addColumn(
        'learning_materials',
        new TableColumn({
          name: 'isRequired',
          type: 'tinyint',
          default: 1,
          isNullable: false,
        }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (
      await queryRunner.hasColumn('learning_materials', 'isRequired')
    ) {
      await queryRunner.dropColumn('learning_materials', 'isRequired');
    }

    if (
      await queryRunner.hasColumn('learning_materials', 'durationSeconds')
    ) {
      await queryRunner.dropColumn(
        'learning_materials',
        'durationSeconds',
      );
    }
  }
}