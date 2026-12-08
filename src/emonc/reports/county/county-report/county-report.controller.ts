import {
  Controller,
  Get,
  Headers,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';

import { CurrentUser } from '../../../../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../../../auth/guards/jwt-auth.guard.js';

import { RequirePermissions } from '../../../../shared/rbac/authorization/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../../../shared/rbac/authorization/guards/permissions.guard.js';
import { SystemModule } from '../../../../shared/rbac/enum/system-module.enum.js';

import { CountyReportService } from './county-report.service.js';
import { ExcelExportService } from '../../exports/excel-export/excel-export.service.js';
import { PdfExportService } from '../../exports/pdf-export/pdf-export.service.js';

interface AuthenticatedUser {
  id: string;
}

@Controller('emonc/reports/county')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CountyReportController {
  constructor(
    private readonly countyReportService: CountyReportService,
    private readonly excelExportService: ExcelExportService,
    private readonly pdfExportService: PdfExportService,
  ) {}

  @Get('summary')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.read')
  getCountySummary(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id')
    organizationAssignmentId: string,
  ) {
    return this.countyReportService.getCountySummary(
      user.id,
      organizationAssignmentId,
    );
  }

  @Get('facilities')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.read')
  getCountyFacilities(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id')
    organizationAssignmentId: string,
  ) {
    return this.countyReportService.getCountyFacilities(
      user.id,
      organizationAssignmentId,
    );
  }

  @Get('mentors')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.read')
  getCountyMentors(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id')
    organizationAssignmentId: string,
  ) {
    return this.countyReportService.getCountyMentors(
      user.id,
      organizationAssignmentId,
    );
  }

  @Get('mentees')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.read')
  getCountyMentees(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id')
    organizationAssignmentId: string,
  ) {
    return this.countyReportService.getCountyMentees(
      user.id,
      organizationAssignmentId,
    );
  }

  /**
   * Export the complete county report as PDF.
   */
  @Get('pdf')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.export')
  async exportCountyReportPdf(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id')
    organizationAssignmentId: string,
    @Res() response: Response,
  ) {
    const report = await this.countyReportService.getCountyReport(
      user.id,
      organizationAssignmentId,
    );

    const buffer =
      await this.pdfExportService.generateCountyReportPdf(report);

    response.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition':
        'attachment; filename="emonc-county-reports.pdf"',
      'Content-Length': buffer.length,
    });

    response.end(buffer);
  }

  /**
   * Export the complete county report as Excel.
   */
  @Get('export')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.export')
  async exportCountyReport(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id')
    organizationAssignmentId: string,
    @Res() response: Response,
  ) {
    const report = await this.countyReportService.getCountyReport(
      user.id,
      organizationAssignmentId,
    );

    const buffer =
      await this.excelExportService.generateCountyReportsExcel(report);

    response.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition':
        'attachment; filename="emonc-county-reports.xlsx"',
      'Content-Length': buffer.length,
    });

    response.end(buffer);
  }
}