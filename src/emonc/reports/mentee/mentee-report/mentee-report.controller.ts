import {
  Controller,
  Get,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';

import { CurrentUser } from '../../../../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../../../auth/guards/jwt-auth.guard.js';

import { RequirePermissions } from '../../../../shared/rbac/authorization/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../../../shared/rbac/authorization/guards/permissions.guard.js';
import { SystemModule } from '../../../../shared/rbac/enum/system-module.enum.js';

import { MenteeReportService } from './mentee-report.service.js';
import { PdfExportService } from '../../exports/pdf-export/pdf-export.service.js';

interface AuthenticatedUser {
  id: string;
}

@Controller('emonc/reports/mentee')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class MenteeReportController {
  constructor(
    private readonly menteeReportService: MenteeReportService,
    private readonly pdfExportService: PdfExportService,
  ) {}

  @Get('me')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.read')
  async getMyReport(@CurrentUser() user: AuthenticatedUser) {
    return this.menteeReportService.getMenteeReport(user.id);
  }

  @Get('me/pdf')
  @RequirePermissions(SystemModule.EMONC, 'emonc.reports.read')
  async downloadMyReportPdf(
    @CurrentUser() user: AuthenticatedUser,
    @Res() response: Response,
  ) {
    const report = await this.menteeReportService.getMenteeReport(user.id);
    const pdf = await this.pdfExportService.generateMenteeReportPdf(report);

    response.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="emonc-mentee-report.pdf"',
      'Content-Length': pdf.length,
    });

    response.end(pdf);
  }
}
