import { MigrationInterface, QueryRunner } from 'typeorm';

// New notification events. Any enum column holding notification events
// is widened to include these values.
const NEW_NOTIFICATION_EVENTS = ['ASSIGNMENT_MOVED', 'DUE_DATE_REMINDER'];

type EnumColumn = {
  TABLE_NAME: string;
  COLUMN_NAME: string;
  COLUMN_TYPE: string;
  IS_NULLABLE: string;
  COLUMN_DEFAULT: string | null;
};

export class EscalationWorkflowAlignment1796200000000 implements MigrationInterface {
  name = 'EscalationWorkflowAlignment1796200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Add ESCALATED assignment status.
    await queryRunner.query(
      `
      ALTER TABLE ` +
        '`caseRecommendationAssignments`' +
        `
      MODIFY ` +
        '`status`' +
        ` enum(
        'PENDING_ACCEPTANCE',
        'ACTIVE',
        'DECLINED',
        'SUPERSEDED',
        'CANCELLED',
        'COMPLETED',
        'ESCALATED'
      ) NOT NULL DEFAULT 'PENDING_ACCEPTANCE'
    `,
    );

    // 2. Add redo count.
    await queryRunner.query(
      `
      ALTER TABLE ` +
        '`caseRecommendationAssignments`' +
        `
      ADD ` +
        '`redoCount`' +
        ` int NOT NULL DEFAULT 0
    `,
    );

    // 3. Create escalation matrix.
    await queryRunner.query(
      `
      CREATE TABLE ` +
        '`escalationMatrix`' +
        ` (
        ` +
        '`id`' +
        ` varchar(36) NOT NULL,
        ` +
        '`facilityId`' +
        ` varchar(36) NOT NULL,
        ` +
        '`escalateToUserId`' +
        ` varchar(36) NOT NULL,
        ` +
        '`acceptanceDays`' +
        ` int NOT NULL DEFAULT 3,
        ` +
        '`activeFrom`' +
        ` date NOT NULL,
        ` +
        '`activeTo`' +
        ` date NULL,
        ` +
        '`createdBy`' +
        ` varchar(36) NULL,
        ` +
        '`updatedBy`' +
        ` varchar(36) NULL,
        ` +
        '`createdAt`' +
        ` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        ` +
        '`updatedAt`' +
        ` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
          ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX ` +
        '`IDX_escalationMatrix_facilityId`' +
        ` (` +
        '`facilityId`' +
        `),
        INDEX ` +
        '`IDX_escalationMatrix_escalateToUserId`' +
        ` (` +
        '`escalateToUserId`' +
        `),
        PRIMARY KEY (` +
        '`id`' +
        `)
      ) ENGINE=InnoDB
    `,
    );

    // 4. Widen notification event enum columns, if any.
    const columns: EnumColumn[] = await queryRunner.query(`
      SELECT
        TABLE_NAME,
        COLUMN_NAME,
        COLUMN_TYPE,
        IS_NULLABLE,
        COLUMN_DEFAULT
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND DATA_TYPE = 'enum'
        AND COLUMN_TYPE LIKE '%''CASE_READY_FOR_CLOSURE''%'
    `);

    for (const column of columns) {
      const missing = NEW_NOTIFICATION_EVENTS.filter(
        (event) => !column.COLUMN_TYPE.includes(`'${event}'`),
      );

      if (missing.length === 0) {
        continue;
      }

      const updatedEnumType = column.COLUMN_TYPE.replace(
        /\)\s*$/,
        `${missing.map((event) => `,'${event}'`).join('')})`,
      );

      const nullable = column.IS_NULLABLE === 'YES' ? 'NULL' : 'NOT NULL';

      const defaultValue =
        column.COLUMN_DEFAULT === null
          ? ''
          : ` DEFAULT '${column.COLUMN_DEFAULT.replace(/'/g, "''")}'`;

      const tableName = column.TABLE_NAME.replace(/`/g, '``');
      const columnName = column.COLUMN_NAME.replace(/`/g, '``');

      await queryRunner.query(`
        ALTER TABLE \`${tableName}\`
        MODIFY \`${columnName}\`
        ${updatedEnumType} ${nullable}${defaultValue}
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `escalationMatrix`');

    await queryRunner.query(
      `
      ALTER TABLE ` +
        '`caseRecommendationAssignments`' +
        `
      DROP COLUMN ` +
        '`redoCount`' +
        `
    `,
    );

    await queryRunner.query(
      `
      UPDATE ` +
        '`caseRecommendationAssignments`' +
        `
      SET ` +
        '`status`' +
        ` = 'ACTIVE'
      WHERE ` +
        '`status`' +
        ` = 'ESCALATED'
    `,
    );

    await queryRunner.query(
      `
      ALTER TABLE ` +
        '`caseRecommendationAssignments`' +
        `
      MODIFY ` +
        '`status`' +
        ` enum(
        'PENDING_ACCEPTANCE',
        'ACTIVE',
        'DECLINED',
        'SUPERSEDED',
        'CANCELLED',
        'COMPLETED'
      ) NOT NULL DEFAULT 'PENDING_ACCEPTANCE'
    `,
    );
  }
}
