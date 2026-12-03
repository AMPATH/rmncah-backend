import { Injectable } from '@nestjs/common';

import { CaseType, CaseStatus } from '../../cases/enums/case.enum.js';
import { ReportsQueryDto } from '../dto/reports-query.dto.js';
import { ReportQueryService } from './report-query.service.js';

@Injectable()
export class OverviewReportsService {
  constructor(private readonly reportQueryService: ReportQueryService) {}

  async getOverview(
    query: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    const base = await this.reportQueryService.buildScopedQuery(
      userId,
      assignmentId,
      query,
    );

    const totalCases = await base.clone().getCount();

    const byTypeRows = await base
      .clone()
      .select('case.caseType', 'caseType')
      .addSelect('COUNT(case.id)', 'count')
      .groupBy('case.caseType')
      .getRawMany<{ caseType: CaseType; count: string }>();

    const byStatusRows = await base
      .clone()
      .select('case.status', 'status')
      .addSelect('COUNT(case.id)', 'count')
      .groupBy('case.status')
      .getRawMany<{ status: CaseStatus; count: string }>();

    const byType = Object.values(CaseType).map((caseType) => ({
      caseType,
      count: Number(
        byTypeRows.find((row) => row.caseType === caseType)?.count ?? 0,
      ),
    }));

    const byStatus = Object.values(CaseStatus).map((status) => ({
      status,
      count: Number(
        byStatusRows.find((row) => row.status === status)?.count ?? 0,
      ),
    }));

    return {
      filters: query,
      totalCases,
      maternalDeaths:
        byType.find((row) => row.caseType === CaseType.MATERNAL)?.count ?? 0,
      perinatalDeaths:
        byType.find((row) => row.caseType === CaseType.PERINATAL)?.count ?? 0,
      nearMisses:
        byType.find((row) => row.caseType === CaseType.NEAR_MISS)?.count ?? 0,
      byType,
      byStatus,
    };
  }
}
