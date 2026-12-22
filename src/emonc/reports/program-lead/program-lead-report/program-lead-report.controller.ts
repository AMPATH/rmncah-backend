
import {
  Controller,
  Get,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';

import { CurrentUser } from '../../../../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../../../auth/guards/jwt-auth.guard.js';

import { RequireProgramLeadReportPermissions } from '../../../../shared/rbac/authorization/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../../../shared/rbac/authorization/guards/permissions.guard.js';
import { SystemModule } from '../../../../shared/rbac/enum/system-module.enum.js';

import { ProgramLeadReportService } from './program-lead-report.service.js';
import { ExcelExportService } from '../../exports/excel-export/excel-export.service.js';
import { PdfExportService } from '../../exports/pdf-export/pdf-export.service.js';

interface AuthenticatedUser {
  id: string;
}

@Controller('emonc/reports/program')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ProgramLeadReportController {
  constructor(
    private readonly programLeadReportService: ProgramLeadReportService,
    private readonly excelExportService: ExcelExportService,
    private readonly pdfExportService: PdfExportService,
  ) {}

  @Get('dashboard')
  @RequireProgramLeadReportPermissions(
    SystemModule.EMONC,
    'emonc.reports.read',
  )
  getProgramDashboard(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.programLeadReportService.getProgramDashboard(user.id);
  }

  @Get('counties')
  @RequireProgramLeadReportPermissions(
    SystemModule.EMONC,
    'emonc.reports.read',
  )
  getCountyPerformance(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.programLeadReportService.getCountyPerformance(user.id);
  }

  @Get('facilities')
  @RequireProgramLeadReportPermissions(
    SystemModule.EMONC,
    'emonc.reports.read',
  )
  getFacilityPerformance(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.programLeadReportService.getFacilityPerformance(user.id);
  }

  @Get('mentors')
  @RequireProgramLeadReportPermissions(
    SystemModule.EMONC,
    'emonc.reports.read',
  )
  getMentorPerformance(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.programLeadReportService.getMentorPerformance(user.id);
  }

  @Get('mentees')
  @RequireProgramLeadReportPermissions(
    SystemModule.EMONC,
    'emonc.reports.read',
  )
  getMenteePerformance(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.programLeadReportService.getMenteePerformance(user.id);
  }

  @Get('modules')
  @RequireProgramLeadReportPermissions(
    SystemModule.EMONC,
    'emonc.reports.read',
  )
  getModulePerformance(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.programLeadReportService.getModulePerformance(user.id);
  }

  /**
   * Export the complete Program Lead report as PDF.
   */
  @Get('pdf')
  @RequireProgramLeadReportPermissions(
    SystemModule.EMONC,
    'emonc.reports.export',
  )
  async exportProgramReportPdf(
    @CurrentUser() user: AuthenticatedUser,
    @Res() response: Response,
  ) {
    const report =
      await this.programLeadReportService.getProgramReportForExport(
        user.id,
      );

    const buffer =
      await this.pdfExportService.generateProgramLeadReportPdf(report);

    const fileName = `emonc-program-report-${new Date()
      .toISOString()
      .slice(0, 10)}.pdf`;

    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${fileName}"`,
    );
    response.setHeader('Content-Length', buffer.length);

    return response.status(200).send(buffer);
  }

  /**
   * Export the complete Program Lead report as Excel.
   */
  @Get('export')
  @RequireProgramLeadReportPermissions(
    SystemModule.EMONC,
    'emonc.reports.export',
  )
  async exportProgramReports(
    @CurrentUser() user: AuthenticatedUser,
    @Res() response: Response,
  ) {
    const report =
      await this.programLeadReportService.getProgramReportForExport(
        user.id,
      );

    const buffer =
      await this.excelExportService.generateProgramLeadReportsExcel(
        report,
      );

    const fileName = `emonc-program-report-${new Date()
      .toISOString()
      .slice(0, 10)}.xlsx`;

    response.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );

    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${fileName}"`,
    );

    response.setHeader('Content-Length', buffer.length);

    return response.status(200).send(buffer);
  }
}
