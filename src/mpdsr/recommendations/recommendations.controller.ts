import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { ApiStandardSuccessResponse } from '../../common/decorators/api-success-response.decorator.js';

import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface.js';
import {
  RequireAnyPermissions,
  RequirePermissions,
} from '../../shared/rbac/authorization/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../shared/rbac/authorization/guards/permissions.guard.js';
import { SystemModule } from '../../shared/rbac/enum/system-module.enum.js';

import { CreateCaseRecommendationDto } from './dto/create-case-recommendation.dto.js';
import { CaseRecommendationResponseDto } from './dto/responses/case-recommendation-response.dto.js';
import { RecommendationsService } from './recommendations.service.js';
import { RecommendationsListService } from './recommendations-list.service.js';
import { ListRecommendationsQueryDto } from './dto/list-recommendations-query.dto.js';
import {
  RecommendationHistoryItemDto,
  RecommendationListResponseDto,
} from './dto/responses/recommendation-list-response.dto.js';

@Controller('recommendations')
@ApiTags('MPDSR - Recommendations')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
export class RecommendationsController {
  constructor(
    private readonly recommendationsService: RecommendationsService,
    private readonly recommendationsListService: RecommendationsListService,
  ) {}

  @ApiOperation({ summary: 'List recommendations visible to the selected user and organization scope' })
  @ApiStandardSuccessResponse(RecommendationListResponseDto, {
    description: 'Recommendations retrieved successfully.',
  })
  @Get()
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.recommendations.read')
  list(
    @Query() query: ListRecommendationsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId?: string,
  ) {
    return this.recommendationsListService.list(query, user.id, assignmentId);
  }

  @ApiOperation({ summary: 'List recommendations escalated to the authenticated PCN Coordinator' })
  @ApiStandardSuccessResponse(RecommendationListResponseDto, {
    description: 'Open escalations assigned to this PCN Coordinator.',
  })
  @Get('escalated-to-me')
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.recommendation_escalations.read')
  listEscalatedToMe(
    @Query() query: ListRecommendationsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.recommendationsListService.listEscalatedToMe(query, user.id);
  }

  @ApiOperation({ summary: 'Create a recommendation for a case' })
  @ApiStandardSuccessResponse(CaseRecommendationResponseDto, {
    description: 'Recommendation created successfully.',
    status: 201,
  })
  @Post('cases/:caseId')
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.recommendations.create')
  create(
    @Param('caseId', new ParseUUIDPipe()) caseId: string,
    @Body() dto: CreateCaseRecommendationDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.recommendationsService.create(
      caseId,
      dto,
      user.id,
      assignmentId,
    );
  }

  @ApiOperation({ summary: 'Retrieve recommendation assignment and escalation history' })
  @ApiStandardSuccessResponse(RecommendationHistoryItemDto, {
    description: 'Recommendation history retrieved successfully.',
    isArray: true,
  })
  @Get(':id/history')
  @RequireAnyPermissions(
    SystemModule.MPDSR,
    'mpdsr.recommendations.read',
    'mpdsr.recommendation_escalations.read',
  )
  history(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId?: string,
  ) {
    return this.recommendationsListService.getHistory(id, user.id, assignmentId);
  }

  @ApiOperation({ summary: 'Retrieve recommendations for a case' })
  @ApiStandardSuccessResponse(CaseRecommendationResponseDto, {
    description:
      'Recommendations retrieved successfully. Each item includes its associated case contributing factor and contributing factor details.',
    isArray: true,
  })
  @Get('cases/:caseId')
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.recommendations.read')
  findAll(
    @Param('caseId', new ParseUUIDPipe()) caseId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.recommendationsService.findAll(
      caseId,
      user.id,
      assignmentId,
    );
  }
}
