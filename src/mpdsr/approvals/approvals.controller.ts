import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface.js';
import { RequirePermissions } from '../../shared/rbac/authorization/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../shared/rbac/authorization/guards/permissions.guard.js';
import { SystemModule } from '../../shared/rbac/enum/system-module.enum.js';

import { ApprovalsService } from './approvals.service.js';
import { DecideCaseClosureDto } from './dto/decide-case-closure.dto.js';

@Controller('approvals')
@ApiTags('MPDSR - Approvals')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
export class ApprovalsController {
  constructor(private readonly approvalsService: ApprovalsService) {}

  @ApiOperation({ summary: 'Check whether a case is ready to be closed' })
  @Get('cases/:caseId/readiness')
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.approvals.read')
  readiness(
    @Param('caseId', new ParseUUIDPipe()) caseId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.approvalsService.getReadiness(caseId, user.id, assignmentId);
  }

  @ApiOperation({ summary: 'Retrieve closure decision history for a case' })
  @Get('cases/:caseId')
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.approvals.read')
  history(
    @Param('caseId', new ParseUUIDPipe()) caseId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.approvalsService.findHistory(caseId, user.id, assignmentId);
  }

  @ApiOperation({
    summary: 'Approve final case closure when all recommendations are verified as complete',
  })
  @Post('cases/:caseId/decision')
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.approvals.decide')
  decide(
    @Param('caseId', new ParseUUIDPipe()) caseId: string,
    @Body() dto: DecideCaseClosureDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.approvalsService.decideClosure(
      caseId,
      dto,
      user.id,
      assignmentId,
    );
  }
}
