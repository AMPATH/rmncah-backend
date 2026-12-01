import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface.js';

import { PermissionsGuard } from '../../shared/rbac/authorization/guards/permissions.guard.js';
import { RequirePermissions } from '../../shared/rbac/authorization/decorators/permissions.decorator.js';
import { SystemModule } from '../../shared/rbac/enum/system-module.enum.js';

import { ApiStandardSuccessResponse } from '../../common/decorators/api-success-response.decorator.js';

import { RecommendationEscalationsService } from './recommendation-escalations.service.js';
import { AssignedEscalationResponseDto } from './dto/responses/assigned-escalation-response.dto.js';
import { UnassignedEscalationResponseDto } from './dto/responses/unassigned-escalation-response.dto.js';

@ApiTags('MPDSR Recommendation Escalations')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
@Controller('recommendation-escalations')
export class RecommendationEscalationsController {
  constructor(
    private readonly recommendationEscalationsService: RecommendationEscalationsService,
  ) {}

  @Post(':id/claim')
  @RequirePermissions(
    SystemModule.MPDSR,
    'mpdsr.recommendation_escalations.claim',
  )
  @ApiStandardSuccessResponse(AssignedEscalationResponseDto, {
    description:
      'Claim an open recommendation escalation that has no assigned PCN Coordinator.',
  })
  claimEscalation(
    @Param('id', new ParseUUIDPipe()) escalationId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.recommendationEscalationsService.claimEscalation(
      escalationId,
      user.id,
    );
  }

  @Get('available')
  @RequirePermissions(
    SystemModule.MPDSR,
    'mpdsr.recommendation_escalations.claim',
  )
  @ApiStandardSuccessResponse(UnassignedEscalationResponseDto, {
    description:
      'List open recommendation escalations that an active PCN Coordinator can claim.',
    isArray: true,
  })
  findAvailableEscalations(@CurrentUser() user: AuthenticatedUser) {
    return this.recommendationEscalationsService.findAvailableEscalations(
      user.id,
    );
  }

  @Get('my')
  @RequirePermissions(
    SystemModule.MPDSR,
    'mpdsr.recommendation_escalations.read',
  )
  @ApiStandardSuccessResponse(AssignedEscalationResponseDto, {
    /*  */
    description:
      'List of open recommendation escalations assigned to the current PCN Coordinator.',
    isArray: true,
  })
  findMyEscalations(@CurrentUser() user: AuthenticatedUser) {
    return this.recommendationEscalationsService.findMyEscalations(user.id);
  }

  @Get('unassigned')
  @RequirePermissions(
    SystemModule.PLATFORM,
    'platform.recommendation_escalations.read',
  )
  @ApiStandardSuccessResponse(UnassignedEscalationResponseDto, {
    description:
      'List of open recommendation escalations without an assigned PCN Coordinator.',
    isArray: true,
  })
  findUnassignedEscalations() {
    return this.recommendationEscalationsService.findUnassignedEscalations();
  }
}
