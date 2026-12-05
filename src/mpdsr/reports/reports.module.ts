import { Module } from '@nestjs/common';

import { RbacModule } from '../../shared/rbac/rbac.module.js';
import { CasesModule } from '../cases/cases.module.js';

import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';
import { ReportScopeService } from './services/report-scope.service.js';
import { ReportQueryService } from './services/report-query.service.js';
import { OverviewReportsService } from './services/overview-reports.service.js';
import { CaseReportsService } from './services/case-reports.service.js';
import { CausesOfDeathReportsService } from './services/causes-of-death-reports.service.js';
import { ContributingFactorReportsService } from './services/contributing-factor-reports.service.js';
import { RecommendationReportsService } from './services/recommendation-reports.service.js';
import { EscalationReportsService } from './services/escalation-reports.service.js';
import { PerformanceReportsService } from './services/performance-reports.service.js';
import { TrendReportsService } from './services/trend-reports.service.js';
import { ReportsExportService } from './exports/reports-export.service.js';
import { ExcelExportService } from './exports/excel-export.service.js';
import { PdfExportService } from './exports/pdf-export.service.js';

@Module({
  imports: [RbacModule, CasesModule],
  controllers: [ReportsController],
  providers: [
    ReportsService,
    ReportScopeService,
    ReportQueryService,
    OverviewReportsService,
    CaseReportsService,
    CausesOfDeathReportsService,
    ContributingFactorReportsService,
    RecommendationReportsService,
    EscalationReportsService,
    PerformanceReportsService,
    TrendReportsService,
    ReportsExportService,
    ExcelExportService,
    PdfExportService,
  ],
  exports: [ReportsService, ReportScopeService],
})
export class ReportsModule {}
