import { Injectable } from '@nestjs/common';

import { ReportsQueryDto } from './dto/reports-query.dto.js';
import { OverviewReportsService } from './services/overview-reports.service.js';
import { CaseReportsService } from './services/case-reports.service.js';
import { CausesOfDeathReportsService } from './services/causes-of-death-reports.service.js';
import { ContributingFactorReportsService } from './services/contributing-factor-reports.service.js';
import { RecommendationReportsService } from './services/recommendation-reports.service.js';
import { EscalationReportsService } from './services/escalation-reports.service.js';
import { PerformanceReportsService } from './services/performance-reports.service.js';
import { TrendReportsService } from './services/trend-reports.service.js';
import { ReportsExportService } from './exports/reports-export.service.js';

@Injectable()
export class ReportsService {
  constructor(
    private readonly overviewReportsService: OverviewReportsService,
    private readonly caseReportsService: CaseReportsService,
    private readonly causesOfDeathReportsService: CausesOfDeathReportsService,
    private readonly contributingFactorReportsService: ContributingFactorReportsService,
    private readonly recommendationReportsService: RecommendationReportsService,
    private readonly escalationReportsService: EscalationReportsService,
    private readonly performanceReportsService: PerformanceReportsService,
    private readonly trendReportsService: TrendReportsService,
    private readonly reportsExportService: ReportsExportService,
  ) {}

  getOverview(query: ReportsQueryDto, userId: string, assignmentId: string) {
    return this.overviewReportsService.getOverview(query, userId, assignmentId);
  }

  getCaseRegister(
    query: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    return this.caseReportsService.getCaseRegister(query, userId, assignmentId);
  }

  getCausesOfDeath(
    query: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    return this.causesOfDeathReportsService.getCausesOfDeath(
      query,
      userId,
      assignmentId,
    );
  }

  getContributingFactors(
    query: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    return this.contributingFactorReportsService.getContributingFactors(
      query,
      userId,
      assignmentId,
    );
  }

  getRecommendations(
    query: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    return this.recommendationReportsService.getRecommendations(
      query,
      userId,
      assignmentId,
    );
  }

  getEscalations(
    query: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    return this.escalationReportsService.getEscalations(
      query,
      userId,
      assignmentId,
    );
  }

  getPerformance(
    query: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    return this.performanceReportsService.getPerformance(
      query,
      userId,
      assignmentId,
    );
  }

  getTrends(
    query: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    return this.trendReportsService.getTrends(
      query,
      userId,
      assignmentId,
    );
  }

  exportXlsx(query: ReportsQueryDto, userId: string, assignmentId: string) {
    return this.reportsExportService.exportXlsx(query, userId, assignmentId);
  }

  exportPdf(query: ReportsQueryDto, userId: string, assignmentId: string) {
    return this.reportsExportService.exportPdf(query, userId, assignmentId);
  }
}
