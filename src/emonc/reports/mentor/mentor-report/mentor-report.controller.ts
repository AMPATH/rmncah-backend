
import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Res,
  UseGuards,
} from '@nestjs/common';

import type { Response } from 'express';

import { CurrentUser } from '../../../../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../../../auth/guards/jwt-auth.guard.js';

import { RequirePermissions } from '../../../../shared/rbac/authorization/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../../../shared/rbac/authorization/guards/permissions.guard.js';
import { SystemModule } from '../../../../shared/rbac/enum/system-module.enum.js';

import { MentorReportService } from './mentor-report.service.js';
import { ExcelExportService } from '../../exports/excel-export/excel-export.service.js';
import { PdfExportService } from '../../exports/pdf-export/pdf-export.service.js';

interface AuthenticatedUser {
  id: string;
}

@Controller('emonc/reports/mentor')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class MentorReportController {
  constructor(
    private readonly mentorReportService: MentorReportService,
    private readonly excelExportService: ExcelExportService,
    private readonly pdfExportService: PdfExportService,
  ) {}

  // ---------------------------------------------------------
  // ALL COHORT JSON REPORTS
  // ---------------------------------------------------------

  @Get('cohorts')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.read')
  getMyCohortReports(@CurrentUser() user: AuthenticatedUser) {
    return this.mentorReportService.getMyCohortReports(user.id);
  }

  // ---------------------------------------------------------
  // ALL COHORT EXCEL EXPORT
  // ---------------------------------------------------------

  @Get('cohorts/export')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.export')
  async exportMyCohortReports(
    @CurrentUser() user: AuthenticatedUser,
    @Res() response: Response,
  ): Promise<void> {
    const reports =
      await this.mentorReportService.getMyDetailedCohortReports(user.id);

    const buffer =
      await this.excelExportService.generateMentorReportsExcel(reports);

    response.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition':
        'attachment; filename="emonc-mentor-cohort-reports.xlsx"',
      'Content-Length': buffer.length,
    });

    response.end(buffer);
  }

  // ---------------------------------------------------------
  // ALL COHORT PDF EXPORT
  // ---------------------------------------------------------

  @Get('cohorts/pdf')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.export')
  async exportMyCohortReportsPdf(
    @CurrentUser() user: AuthenticatedUser,
    @Res() response: Response,
  ): Promise<void> {
    const reports =
      await this.mentorReportService.getMyDetailedCohortReports(user.id);

    const buffer =
      await this.pdfExportService.generateMentorReportsPdf(reports);

    response.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition':
        'attachment; filename="emonc-mentor-cohort-reports.pdf"',
      'Content-Length': buffer.length,
    });

    response.end(buffer);
  }

  // ---------------------------------------------------------
  // SINGLE COHORT JSON REPORT
  // ---------------------------------------------------------

  @Get('cohorts/:cohortId')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.read')
  getCohortReport(
    @Param('cohortId', ParseUUIDPipe) cohortId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.mentorReportService.getCohortReport(cohortId, user.id);
  }

  // ---------------------------------------------------------
  // SINGLE COHORT EXCEL EXPORT
  // ---------------------------------------------------------

  @Get('cohorts/:cohortId/export')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.export')
  async exportCohortReport(
    @Param('cohortId', ParseUUIDPipe) cohortId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() response: Response,
  ): Promise<void> {
    const report = await this.mentorReportService.getCohortReport(
      cohortId,
      user.id,
    );

    const buffer =
      await this.excelExportService.generateMentorReportsExcel([report]);

    response.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition':
        `attachment; filename="emonc-mentor-cohort-${cohortId}.xlsx"`,
      'Content-Length': buffer.length,
    });

    response.end(buffer);
  }

  // ---------------------------------------------------------
  // SINGLE COHORT PDF EXPORT
  // ---------------------------------------------------------

  @Get('cohorts/:cohortId/pdf')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.export')
  async exportCohortReportPdf(
    @Param('cohortId', ParseUUIDPipe) cohortId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() response: Response,
  ): Promise<void> {
    const report = await this.mentorReportService.getCohortReport(
      cohortId,
      user.id,
    );

    const buffer =
      await this.pdfExportService.generateMentorReportPdf(report);

    response.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition':
        `attachment; filename="emonc-mentor-cohort-${cohortId}.pdf"`,
      'Content-Length': buffer.length,
    });

    response.end(buffer);
  }
}
