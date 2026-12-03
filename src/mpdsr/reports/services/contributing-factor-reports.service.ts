import { Injectable } from '@nestjs/common';

import { CaseContributingFactorSource } from '../../cases/enums/case-contributing-factor.enum.js';
import { ReportsQueryDto } from '../dto/reports-query.dto.js';
import { ReportQueryService } from './report-query.service.js';

@Injectable()
export class ContributingFactorReportsService {
  constructor(
    private readonly reportQueryService: ReportQueryService,
  ) {}

  async getContributingFactors(
    query: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    const scopedQuery = await this.reportQueryService.buildScopedQuery(
      userId,
      assignmentId,
      query,
    );

    const totalCasesResult = await scopedQuery
      .clone()
      .select('COUNT(DISTINCT case.id)', 'totalCases')
      .getRawOne<{ totalCases: string | number }>();

    const rows = await scopedQuery
      .clone()
      .innerJoin('case.contributingFactors', 'caseFactor')
      .innerJoin('caseFactor.contributingFactor', 'factor')
      .andWhere('caseFactor.isActive = :caseFactorActive', {
        caseFactorActive: true,
      })
      .andWhere('factor.isActive = :factorActive', {
        factorActive: true,
      })
      .select('factor.id', 'factorId')
      .addSelect('factor.code', 'factorCode')
      .addSelect('factor.name', 'factorName')
      .addSelect('factor.delayLevel', 'delayLevel')
      .addSelect('COUNT(DISTINCT case.id)', 'caseCount')
      .addSelect(
        `COUNT(DISTINCT CASE WHEN caseFactor.source = :reporterSource THEN case.id END)`,
        'reporterSelectedCaseCount',
      )
      .addSelect(
        `COUNT(DISTINCT CASE WHEN caseFactor.source = :chairSource THEN case.id END)`,
        'chairAddedCaseCount',
      )
      .setParameters({
        reporterSource: CaseContributingFactorSource.REPORTER,
        chairSource: CaseContributingFactorSource.CHAIR,
      })
      .groupBy('factor.id')
      .addGroupBy('factor.code')
      .addGroupBy('factor.name')
      .addGroupBy('factor.delayLevel')
      .orderBy('factor.delayLevel', 'ASC')
      .addOrderBy('factor.name', 'ASC')
      .getRawMany<{
        factorId: string;
        factorCode: string;
        factorName: string;
        delayLevel: string;
        caseCount: string | number;
        reporterSelectedCaseCount: string | number;
        chairAddedCaseCount: string | number;
      }>();

    return {
      totalCases: Number(totalCasesResult?.totalCases ?? 0),
      factors: rows.map((row) => ({
        factorId: row.factorId,
        factorCode: row.factorCode,
        factorName: row.factorName,
        delayLevel: row.delayLevel,
        caseCount: Number(row.caseCount),
        reporterSelectedCaseCount: Number(row.reporterSelectedCaseCount),
        chairAddedCaseCount: Number(row.chairAddedCaseCount),
      })),
    };
  }
}
