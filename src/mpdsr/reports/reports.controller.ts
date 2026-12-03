import {
  Controller,
  Get,
  Headers,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface.js';

import { RequirePermissions } from '../../shared/rbac/authorization/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../shared/rbac/authorization/guards/permissions.guard.js';
import { SystemModule } from '../../shared/rbac/enum/system-module.enum.js';

import { ReportsQueryDto } from './dto/reports-query.dto.js';
import { ReportsService } from './reports.service.js';

@Controller('reports')
@ApiTags('MPDSR - Reports')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Retrieve the scoped MPDSR reports overview' })
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.reports.read')
  getOverview(
    @Query() query: ReportsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.reportsService.getOverview(
      query,
      user.id,
      assignmentId,
    );
  }

  @Get('causes-of-death')
  @ApiOperation({
    summary: 'Retrieve scoped maternal and perinatal final causes of death',
  })
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.reports.read')
  getCausesOfDeath(
    @Query() query: ReportsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.reportsService.getCausesOfDeath(
      query,
      user.id,
      assignmentId,
    );
  }

  @Get('case-register')
  @ApiOperation({ summary: 'Retrieve the scoped MPDSR case register' })
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.reports.read')
  getCaseRegister(
    @Query() query: ReportsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.reportsService.getCaseRegister(
      query,
      user.id,
      assignmentId,
    );
  }

  @Get('contributing-factors')
  @ApiOperation({
    summary: 'Retrieve scoped active contributing factors by delay level',
  })
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.reports.read')
  getContributingFactors(
    @Query() query: ReportsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.reportsService.getContributingFactors(
      query,
      user.id,
      assignmentId,
    );
  }

  @Get('recommendations')
  @ApiOperation({
    summary: 'Retrieve scoped recommendation assignments and latest verification',
  })
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.reports.read')
  getRecommendations(
    @Query() query: ReportsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.reportsService.getRecommendations(
      query,
      user.id,
      assignmentId,
    );
  }

  @Get('trends')
  @ApiOperation({
    summary: 'Retrieve scoped monthly MPDSR case trends by case type',
  })
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.reports.read')
  getTrends(
    @Query() query: ReportsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.reportsService.getTrends(
      query,
      user.id,
      assignmentId,
    );
  }

  @Get('performance')
  @ApiOperation({
    summary: 'Retrieve scoped case review and recommendation performance metrics',
  })
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.reports.read')
  getPerformance(
    @Query() query: ReportsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.reportsService.getPerformance(
      query,
      user.id,
      assignmentId,
    );
  }

  @Get('escalations')
  @ApiOperation({
    summary: 'Retrieve scoped recommendation escalation records and summaries',
  })
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.reports.read')
  getEscalations(
    @Query() query: ReportsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.reportsService.getEscalations(
      query,
      user.id,
      assignmentId,
    );
  }

  @Get('export/xlsx')
  @ApiOperation({ summary: 'Download scoped MPDSR reports as an Excel workbook' })
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.reports.export')
  async exportXlsx(
    @Query() query: ReportsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    const buffer = await this.reportsService.exportXlsx(
      query,
      user.id,
      assignmentId,
    );

    return new StreamableFile(buffer, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: 'attachment; filename="mpdsr-reports.xlsx"',
    });
  }

  @Get('export/pdf')
  @ApiOperation({ summary: 'Download scoped MPDSR reports as a PDF document' })
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.reports.export')
  async exportPdf(
    @Query() query: ReportsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    const buffer = await this.reportsService.exportPdf(
      query,
      user.id,
      assignmentId,
    );

    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: 'attachment; filename="mpdsr-reports.pdf"',
    });
  }
}
