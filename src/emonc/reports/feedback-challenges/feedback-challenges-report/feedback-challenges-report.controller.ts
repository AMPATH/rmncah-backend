
import {
  Controller,
  Get,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';

import type {
  Request,
  Response as ExpressResponse,
} from 'express';

import { FeedbackChallengesReportService } from './feedback-challenges-report.service.js';

import { ReportFilterDto } from '../../dto/report-filter.dto.js';

import { ExcelExportService } from '../../exports/excel-export/excel-export.service.js';
import { PdfExportService } from '../../exports/pdf-export/pdf-export.service.js';

import { PermissionsGuard } from '../../../../shared/rbac/authorization/guards/permissions.guard.js';

import { SystemModule } from '../../../../shared/rbac/enum/system-module.enum.js';
import { JwtAuthGuard } from '../../../../auth/guards/jwt-auth.guard.js';

import {
  RequirePermissions,
  RequireProgramLeadReportPermissions,
} from '../../../../shared/rbac/authorization/decorators/permissions.decorator.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    sub?: string;
    organizationAssignmentId?: string;
  };
  organizationAssignmentId?: string;
  headers: Request['headers'] & {
    'x-organization-assignment-id'?: string;
  };
}

@Controller('emonc/reports')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class FeedbackChallengesReportController {
  constructor(
    private readonly feedbackChallengesReportService: FeedbackChallengesReportService,
    private readonly excelExportService: ExcelExportService,
    private readonly pdfExportService: PdfExportService,
  ) {}

  private getUserId(req: AuthenticatedRequest): string {
    const userId = req.user?.id ?? req.user?.sub;

    if (!userId) {
      throw new Error('Authenticated user ID was not found.');
    }

    return userId;
  }

  private getOrganizationAssignmentId(
    req: AuthenticatedRequest,
  ): string {
    const assignmentId =
      req.organizationAssignmentId ??
      req.user?.organizationAssignmentId ??
      req.headers['x-organization-assignment-id'];

    if (!assignmentId || Array.isArray(assignmentId)) {
      throw new Error(
        'x-organization-assignment-id header is required.',
      );
    }

    return assignmentId;
  }

  private sendExcel(
    response: ExpressResponse,
    buffer: Buffer,
    filename: string,
  ): void {
    response.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );

    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`,
    );

    response.setHeader('Content-Length', buffer.length);
    response.end(buffer);
  }

  private sendPdf(
    response: ExpressResponse,
    buffer: Buffer,
    filename: string,
  ): void {
    response.setHeader('Content-Type', 'application/pdf');

    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`,
    );

    response.setHeader('Content-Length', buffer.length);
    response.end(buffer);
  }

  // ---------------------------------------------------------
  // COUNTY MENTOR RH - JSON REPORTS
  // ---------------------------------------------------------

  @Get('feedback-challenges/county')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.read')
  getCountyFeedbackChallengesReport(
    @Req() req: AuthenticatedRequest,
    @Query() filter: ReportFilterDto,
  ) {
    return this.feedbackChallengesReportService
      .getCountyFeedbackChallengesReport(
        this.getUserId(req),
        this.getOrganizationAssignmentId(req),
        filter,
      );
  }

  @Get('feedback/county')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.read')
  getCountyFeedbackReport(
    @Req() req: AuthenticatedRequest,
    @Query() filter: ReportFilterDto,
  ) {
    return this.feedbackChallengesReportService
      .getCountyFeedbackReport(
        this.getUserId(req),
        this.getOrganizationAssignmentId(req),
        filter,
      );
  }

  @Get('challenges/county')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.read')
  getCountyChallengeReport(
    @Req() req: AuthenticatedRequest,
    @Query() filter: ReportFilterDto,
  ) {
    return this.feedbackChallengesReportService
      .getCountyChallengeReport(
        this.getUserId(req),
        this.getOrganizationAssignmentId(req),
        filter,
      );
  }

  // ---------------------------------------------------------
  // COUNTY MENTOR RH - EXCEL EXPORT
  // ---------------------------------------------------------

  @Get('feedback-challenges/county/export')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.export')
  async exportCountyFeedbackChallengesReport(
    @Req() req: AuthenticatedRequest,
    @Query() filter: ReportFilterDto,
    @Res() response: ExpressResponse,
  ): Promise<void> {
    const report =
      await this.feedbackChallengesReportService
        .getCountyFeedbackChallengesReport(
          this.getUserId(req),
          this.getOrganizationAssignmentId(req),
          filter,
        );

    const buffer =
      await this.excelExportService
        .generateFeedbackChallengesExcel(report);

    this.sendExcel(
      response,
      buffer,
      'emonc-county-feedback-challenges-report.xlsx',
    );
  }

  // ---------------------------------------------------------
  // COUNTY MENTOR RH - PDF EXPORT
  // ---------------------------------------------------------

  @Get('feedback-challenges/county/pdf')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.export')
  async exportCountyFeedbackChallengesPdf(
    @Req() req: AuthenticatedRequest,
    @Query() filter: ReportFilterDto,
    @Res() response: ExpressResponse,
  ): Promise<void> {
    const report =
      await this.feedbackChallengesReportService
        .getCountyFeedbackChallengesReport(
          this.getUserId(req),
          this.getOrganizationAssignmentId(req),
          filter,
        );

    const buffer =
      await this.pdfExportService
        .generateFeedbackChallengesReportPdf(report);

    this.sendPdf(
      response,
      buffer,
      'emonc-county-feedback-challenges-report.pdf',
    );
  }

  // ---------------------------------------------------------
  // PROGRAM LEAD - JSON REPORTS
  // ---------------------------------------------------------

  @Get('feedback-challenges/program')
  @RequireProgramLeadReportPermissions(
    SystemModule.EMONC,
    'emonc.reports.read',
  )
  getProgramFeedbackChallengesReport(
    @Req() req: AuthenticatedRequest,
    @Query() filter: ReportFilterDto,
  ) {
    return this.feedbackChallengesReportService
      .getProgramFeedbackChallengesReport(
        this.getUserId(req),
        filter,
      );
  }

  @Get('feedback/program')
  @RequireProgramLeadReportPermissions(
    SystemModule.EMONC,
    'emonc.reports.read',
  )
  getProgramFeedbackReport(
    @Req() req: AuthenticatedRequest,
    @Query() filter: ReportFilterDto,
  ) {
    return this.feedbackChallengesReportService
      .getProgramFeedbackReport(
        this.getUserId(req),
        filter,
      );
  }

  @Get('challenges/program')
  @RequireProgramLeadReportPermissions(
    SystemModule.EMONC,
    'emonc.reports.read',
  )
  getProgramChallengeReport(
    @Req() req: AuthenticatedRequest,
    @Query() filter: ReportFilterDto,
  ) {
    return this.feedbackChallengesReportService
      .getProgramChallengeReport(
        this.getUserId(req),
        filter,
      );
  }

  // ---------------------------------------------------------
  // PROGRAM LEAD - EXCEL EXPORT
  // ---------------------------------------------------------

  @Get('feedback-challenges/program/export')
  @RequireProgramLeadReportPermissions(
    SystemModule.EMONC,
    'emonc.reports.export',
  )
  async exportProgramFeedbackChallengesReport(
    @Req() req: AuthenticatedRequest,
    @Query() filter: ReportFilterDto,
    @Res() response: ExpressResponse,
  ): Promise<void> {
    const report =
      await this.feedbackChallengesReportService
        .getProgramFeedbackChallengesReport(
          this.getUserId(req),
          filter,
        );

    const buffer =
      await this.excelExportService
        .generateFeedbackChallengesExcel(report);

    this.sendExcel(
      response,
      buffer,
      'emonc-program-feedback-challenges-report.xlsx',
    );
  }

  // ---------------------------------------------------------
  // PROGRAM LEAD - PDF EXPORT
  // ---------------------------------------------------------

  @Get('feedback-challenges/program/pdf')
  @RequireProgramLeadReportPermissions(
    SystemModule.EMONC,
    'emonc.reports.export',
  )
  async exportProgramFeedbackChallengesPdf(
    @Req() req: AuthenticatedRequest,
    @Query() filter: ReportFilterDto,
    @Res() response: ExpressResponse,
  ): Promise<void> {
    const report =
      await this.feedbackChallengesReportService
        .getProgramFeedbackChallengesReport(
          this.getUserId(req),
          filter,
        );

    const buffer =
      await this.pdfExportService
        .generateFeedbackChallengesReportPdf(report);

    this.sendPdf(
      response,
      buffer,
      'emonc-program-feedback-challenges-report.pdf',
    );
  }
}
