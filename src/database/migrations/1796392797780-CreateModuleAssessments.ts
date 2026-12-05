
import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableForeignKey,
  TableIndex,
} from 'typeorm';

export class CreateModuleAssessments1796392797780
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Module assessments
    await queryRunner.createTable(
      new Table({
        name: 'emoncModuleAssessments',
        columns: [
          {
            name: 'id',
            type: 'varchar',
            length: '36',
            isPrimary: true,
          },
          {
            name: 'title',
            type: 'varchar',
            length: '200',
          },
          {
            name: 'description',
            type: 'text',
            isNullable: true,
          },
          {
            name: 'type',
            type: 'enum',
            enum: ['SECTION_QUIZ', 'FINAL_EXAM'],
          },
          {
            name: 'trainingModuleId',
            type: 'varchar',
            length: '36',
          },
          {
            name: 'moduleSectionId',
            type: 'varchar',
            length: '36',
            isNullable: true,
          },
          {
            name: 'passMark',
            type: 'decimal',
            precision: 5,
            scale: 2,
            default: 80,
          },
          {
            name: 'isPublished',
            type: 'tinyint',
            default: 0,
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
      'emoncModuleAssessments',
      new TableIndex({
        name: 'IDX_module_assessment_module',
        columnNames: ['trainingModuleId'],
      }),
    );

    await queryRunner.createIndex(
      'emoncModuleAssessments',
      new TableIndex({
        name: 'IDX_module_assessment_section',
        columnNames: ['moduleSectionId'],
      }),
    );

    await queryRunner.createIndex(
      'emoncModuleAssessments',
      new TableIndex({
        name: 'IDX_module_assessment_type',
        columnNames: ['type'],
      }),
    );

    await queryRunner.createForeignKeys(
      'emoncModuleAssessments',
      [
        new TableForeignKey({
          name: 'FK_module_assessment_training_module',
          columnNames: ['trainingModuleId'],
          referencedTableName: 'training_modules',
          referencedColumnNames: ['id'],
          onDelete: 'CASCADE',
        }),
        new TableForeignKey({
          name: 'FK_module_assessment_module_section',
          columnNames: ['moduleSectionId'],
          referencedTableName: 'module_sections',
          referencedColumnNames: ['id'],
          onDelete: 'CASCADE',
        }),
      ],
    );

    // 2. Assessment questions
    await queryRunner.createTable(
      new Table({
        name: 'emoncAssessmentQuestions',
        columns: [
          {
            name: 'id',
            type: 'varchar',
            length: '36',
            isPrimary: true,
          },
          {
            name: 'assessmentId',
            type: 'varchar',
            length: '36',
          },
          {
            name: 'questionText',
            type: 'text',
          },
          {
            name: 'type',
            type: 'enum',
            enum: ['MULTIPLE_CHOICE', 'TRUE_FALSE'],
          },
          {
            name: 'options',
            type: 'json',
            isNullable: true,
          },
          {
            name: 'correctAnswer',
            type: 'varchar',
            length: '500',
          },
          {
            name: 'points',
            type: 'int',
            default: 1,
          },
          {
            name: 'displayOrder',
            type: 'int',
            default: 1,
          },
          {
            name: 'isActive',
            type: 'tinyint',
            default: 1,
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
      'emoncAssessmentQuestions',
      new TableIndex({
        name: 'IDX_assessment_question_assessment',
        columnNames: ['assessmentId'],
      }),
    );

    await queryRunner.createIndex(
      'emoncAssessmentQuestions',
      new TableIndex({
        name: 'IDX_assessment_question_order',
        columnNames: ['assessmentId', 'displayOrder'],
      }),
    );

    await queryRunner.createForeignKey(
      'emoncAssessmentQuestions',
      new TableForeignKey({
        name: 'FK_assessment_question_assessment',
        columnNames: ['assessmentId'],
        referencedTableName: 'emoncModuleAssessments',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    );

    // 3. Assessment attempts
    await queryRunner.createTable(
      new Table({
        name: 'emoncAssessmentAttempts',
        columns: [
          {
            name: 'id',
            type: 'varchar',
            length: '36',
            isPrimary: true,
          },
          {
            name: 'assessmentId',
            type: 'varchar',
            length: '36',
          },
          {
            name: 'menteeId',
            type: 'varchar',
            length: '36',
          },
          {
            name: 'progressId',
            type: 'varchar',
            length: '36',
          },
          {
            name: 'attemptNumber',
            type: 'int',
          },
          {
            name: 'score',
            type: 'decimal',
            precision: 5,
            scale: 2,
            default: 0,
          },
          {
            name: 'passMark',
            type: 'decimal',
            precision: 5,
            scale: 2,
            default: 80,
          },
          {
            name: 'status',
            type: 'enum',
            enum: ['IN_PROGRESS', 'PASSED', 'FAILED'],
            default: "'IN_PROGRESS'",
          },
          {
            name: 'startedAt',
            type: 'datetime',
            isNullable: true,
          },
          {
            name: 'submittedAt',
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
      'emoncAssessmentAttempts',
      new TableIndex({
        name: 'IDX_assessment_attempt_mentee',
        columnNames: ['menteeId'],
      }),
    );

    await queryRunner.createIndex(
      'emoncAssessmentAttempts',
      new TableIndex({
        name: 'IDX_assessment_attempt_assessment',
        columnNames: ['assessmentId'],
      }),
    );

    await queryRunner.createIndex(
      'emoncAssessmentAttempts',
      new TableIndex({
        name: 'UQ_assessment_attempt_number',
        columnNames: ['assessmentId', 'menteeId', 'attemptNumber'],
        isUnique: true,
      }),
    );

    await queryRunner.createForeignKeys(
      'emoncAssessmentAttempts',
      [
        new TableForeignKey({
          name: 'FK_assessment_attempt_assessment',
          columnNames: ['assessmentId'],
          referencedTableName: 'emoncModuleAssessments',
          referencedColumnNames: ['id'],
          onDelete: 'CASCADE',
        }),
        new TableForeignKey({
          name: 'FK_assessment_attempt_mentee',
          columnNames: ['menteeId'],
          referencedTableName: 'users',
          referencedColumnNames: ['id'],
          onDelete: 'RESTRICT',
        }),
        new TableForeignKey({
          name: 'FK_assessment_attempt_progress',
          columnNames: ['progressId'],
          referencedTableName: 'learningProgress',
          referencedColumnNames: ['id'],
          onDelete: 'CASCADE',
        }),
      ],
    );

    // 4. Assessment attempt answers
    await queryRunner.createTable(
      new Table({
        name: 'emoncAssessmentAttemptAnswers',
        columns: [
          {
            name: 'id',
            type: 'varchar',
            length: '36',
            isPrimary: true,
          },
          {
            name: 'attemptId',
            type: 'varchar',
            length: '36',
          },
          {
            name: 'questionId',
            type: 'varchar',
            length: '36',
          },
          {
            name: 'submittedAnswer',
            type: 'text',
          },
          {
            name: 'isCorrect',
            type: 'tinyint',
            default: 0,
          },
          {
            name: 'earnedPoints',
            type: 'int',
            default: 0,
          },
          {
            name: 'maxPoints',
            type: 'int',
          },
          {
            name: 'createdAt',
            type: 'datetime',
            default: 'CURRENT_TIMESTAMP',
          },
        ],
      }),
      true,
    );

    await queryRunner.createIndex(
      'emoncAssessmentAttemptAnswers',
      new TableIndex({
        name: 'UQ_assessment_attempt_question',
        columnNames: ['attemptId', 'questionId'],
        isUnique: true,
      }),
    );

    await queryRunner.createForeignKeys(
      'emoncAssessmentAttemptAnswers',
      [
        new TableForeignKey({
          name: 'FK_assessment_answer_attempt',
          columnNames: ['attemptId'],
          referencedTableName: 'emoncAssessmentAttempts',
          referencedColumnNames: ['id'],
          onDelete: 'CASCADE',
        }),
        new TableForeignKey({
          name: 'FK_assessment_answer_question',
          columnNames: ['questionId'],
          referencedTableName: 'emoncAssessmentQuestions',
          referencedColumnNames: ['id'],
          onDelete: 'RESTRICT',
        }),
      ],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable(
      'emoncAssessmentAttemptAnswers',
      true,
    );

    await queryRunner.dropTable(
      'emoncAssessmentAttempts',
      true,
    );

    await queryRunner.dropTable(
      'emoncAssessmentQuestions',
      true,
    );

    await queryRunner.dropTable(
      'emoncModuleAssessments',
      true,
    );
  }
}
