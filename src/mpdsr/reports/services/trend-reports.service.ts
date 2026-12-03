import { Injectable } from '@nestjs/common';

import {
  BirthOutcome,
  CaseType,
} from '../../cases/enums/case.enum.js';
import { ReportsQueryDto } from '../dto/reports-query.dto.js';
import { ReportQueryService } from './report-query.service.js';

type TrendRow = {
  period: string;
  caseType: CaseType;
  outcome: string;
  count: string | number;
};

const OUTCOME_GROUPS = [
  { caseType: CaseType.MATERNAL, outcome: 'MATERNAL_DEATH' },
  ...Object.values(BirthOutcome).map((outcome) => ({
    caseType: CaseType.PERINATAL,
    outcome,
  })),
  { caseType: CaseType.NEAR_MISS, outcome: 'NEAR_MISS' },
];

@Injectable()
export class TrendReportsService {
  constructor(
    private readonly reportQueryService: ReportQueryService,
  ) {}

  async getTrends(
    query: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    const scopedQuery = await this.reportQueryService.buildScopedQuery(
      userId,
      assignmentId,
      query,
    );

    const [monthlyRows, yearlyRows] = await Promise.all([
      this.getGroupedRows(scopedQuery, '%Y-%m'),
      this.getGroupedRows(scopedQuery, '%Y'),
    ]);

    return {
      filters: query,
      months: this.buildPeriods(monthlyRows),
      years: this.buildPeriods(yearlyRows),
    };
  }

  private async getGroupedRows(
    scopedQuery: Awaited<ReturnType<ReportQueryService['buildScopedQuery']>>,
    dateFormat: string,
  ): Promise<TrendRow[]> {
    return scopedQuery
      .clone()
      .leftJoin('case.perinatalDetails', 'trendPerinatalDetails')
      .select(`DATE_FORMAT(case.notificationDate, '${dateFormat}')`, 'period')
      .addSelect('case.caseType', 'caseType')
      .addSelect(
        `CASE
          WHEN case.caseType = :maternalCaseType THEN 'MATERNAL_DEATH'
          WHEN case.caseType = :perinatalCaseType THEN COALESCE(trendPerinatalDetails.birthOutcome, 'UNKNOWN')
          ELSE 'NEAR_MISS'
        END`,
        'outcome',
      )
      .addSelect('COUNT(DISTINCT case.id)', 'count')
      .setParameters({
        maternalCaseType: CaseType.MATERNAL,
        perinatalCaseType: CaseType.PERINATAL,
      })
      .groupBy(`DATE_FORMAT(case.notificationDate, '${dateFormat}')`)
      .addGroupBy('case.caseType')
      .addGroupBy(
        `CASE
          WHEN case.caseType = :maternalCaseType THEN 'MATERNAL_DEATH'
          WHEN case.caseType = :perinatalCaseType THEN COALESCE(trendPerinatalDetails.birthOutcome, 'UNKNOWN')
          ELSE 'NEAR_MISS'
        END`,
      )
      .orderBy('period', 'ASC')
      .addOrderBy('case.caseType', 'ASC')
      .addOrderBy('outcome', 'ASC')
      .getRawMany<TrendRow>();
  }

  private buildPeriods(rows: TrendRow[]) {
    const periods = [...new Set(rows.map((row) => row.period))];

    return periods.map((period) => {
      const periodRows = rows.filter((row) => row.period === period);

      return {
        period,
        totalCases: periodRows.reduce(
          (total, row) => total + Number(row.count),
          0,
        ),
        byType: Object.values(CaseType).map((caseType) => ({
          caseType,
          count: periodRows
            .filter((row) => row.caseType === caseType)
            .reduce((total, row) => total + Number(row.count), 0),
        })),
        byOutcome: OUTCOME_GROUPS.map(({ caseType, outcome }) => ({
          caseType,
          outcome,
          count: Number(
            periodRows.find(
              (row) => row.caseType === caseType && row.outcome === outcome,
            )?.count ?? 0,
          ),
        })),
      };
    });
  }
}
