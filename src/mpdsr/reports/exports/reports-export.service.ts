import { Injectable } from '@nestjs/common';

import { ReportsQueryDto } from '../dto/reports-query.dto.js';
import { OverviewReportsService } from '../services/overview-reports.service.js';
import { CaseReportsService } from '../services/case-reports.service.js';
import { CausesOfDeathReportsService } from '../services/causes-of-death-reports.service.js';
import { ContributingFactorReportsService } from '../services/contributing-factor-reports.service.js';
import { RecommendationReportsService } from '../services/recommendation-reports.service.js';
import { EscalationReportsService } from '../services/escalation-reports.service.js';
import { PerformanceReportsService } from '../services/performance-reports.service.js';
import { TrendReportsService } from '../services/trend-reports.service.js';

import { ExcelExportService } from './excel-export.service.js';
import { PdfExportService } from './pdf-export.service.js';

const EXPORT_PAGE_SIZE = 100;

@Injectable()
export class ReportsExportService {
  constructor(
    private readonly overviewReportsService: OverviewReportsService,
    private readonly caseReportsService: CaseReportsService,
    private readonly causesOfDeathReportsService: CausesOfDeathReportsService,
    private readonly contributingFactorReportsService: ContributingFactorReportsService,
    private readonly recommendationReportsService: RecommendationReportsService,
    private readonly escalationReportsService: EscalationReportsService,
    private readonly performanceReportsService: PerformanceReportsService,
    private readonly trendReportsService: TrendReportsService,
    private readonly excelExportService: ExcelExportService,
    private readonly pdfExportService: PdfExportService,
  ) {}

  async exportXlsx(
    query: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ): Promise<Buffer> {
    const data = await this.buildReportData(query, userId, assignmentId);
    return this.excelExportService.export(data);
  }

  async exportPdf(
    query: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ): Promise<Buffer> {
    const data = await this.buildReportData(query, userId, assignmentId);
    return this.pdfExportService.export(data);
  }

  private async buildReportData(
    query: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    const filters: ReportsQueryDto = {
      ...query,
      page: 1,
      limit: EXPORT_PAGE_SIZE,
    };

    // Each section uses the same scoped report services as the JSON endpoints.
    const overview = await this.overviewReportsService.getOverview(
      filters,
      userId,
      assignmentId,
    );

    const causes = await this.causesOfDeathReportsService.getCausesOfDeath(
      filters,
      userId,
      assignmentId,
    );

    const factors =
      await this.contributingFactorReportsService.getContributingFactors(
        filters,
        userId,
        assignmentId,
      );

    const trends = await this.trendReportsService.getTrends(
      filters,
      userId,
      assignmentId,
    );

    const cases = await this.collectPages(
      (page) =>
        this.caseReportsService.getCaseRegister(
          { ...filters, page },
          userId,
          assignmentId,
        ),
      (result) => result.data,
      (result) => result.meta.total,
    );

    const recommendations = await this.collectPages(
      (page) =>
        this.recommendationReportsService.getRecommendations(
          { ...filters, page },
          userId,
          assignmentId,
        ),
      (result) => result.assignments,
      (result) => result.total,
    );

    const escalations = await this.collectPages(
      (page) =>
        this.escalationReportsService.getEscalations(
          { ...filters, page },
          userId,
          assignmentId,
        ),
      (result) => result.escalations,
      (result) => result.total,
    );

    const performance = await this.collectPerformance(
      filters,
      userId,
      assignmentId,
    );

    return {
      generatedAt: new Date(),
      filters: query,
      overview,
      cases,
      causes,
      factors,
      trends,
      recommendations,
      escalations,
      performance,
    };
  }

  private async collectPages<T>(
    fetchPage: (page: number) => Promise<T>,
    getRows: (result: T) => any[],
    getTotal: (result: T) => number,
  ): Promise<any[]> {
    const firstPage = await fetchPage(1);
    const rows = [...getRows(firstPage)];
    const total = getTotal(firstPage);
    const totalPages = Math.ceil(total / EXPORT_PAGE_SIZE);

    for (let page = 2; page <= totalPages; page += 1) {
      const result = await fetchPage(page);
      rows.push(...getRows(result));
    }

    return rows;
  }

  private async collectPerformance(
    filters: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    const firstPage = await this.performanceReportsService.getPerformance(
      { ...filters, page: 1 },
      userId,
      assignmentId,
    );

    const reviews = [...firstPage.reviewPerformance.reviews];
    const assignments = [
      ...firstPage.recommendationPerformance.assignments,
    ];

    const totalReviewCases = firstPage.reviewPerformance.totalCases;
    const totalAssignments =
      firstPage.recommendationPerformance.totalAssignments;

    const totalPages = Math.ceil(
      Math.max(totalReviewCases, totalAssignments) / EXPORT_PAGE_SIZE,
    );

    for (let page = 2; page <= totalPages; page += 1) {
      const result = await this.performanceReportsService.getPerformance(
        { ...filters, page },
        userId,
        assignmentId,
      );

      reviews.push(...result.reviewPerformance.reviews);
      assignments.push(...result.recommendationPerformance.assignments);
    }

    return {
      ...firstPage,
      reviewPerformance: {
        ...firstPage.reviewPerformance,
        reviews,
      },
      recommendationPerformance: {
        ...firstPage.recommendationPerformance,
        assignments,
      },
    };
  }
}
