import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';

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

import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface.js';
import { RequirePermissions } from '../../shared/rbac/authorization/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../shared/rbac/authorization/guards/permissions.guard.js';
import { SystemModule } from '../../shared/rbac/enum/system-module.enum.js';

import { ReviewCaseCauseDto } from './dto/review-case-cause.dto.js';
import { ReviewCaseContributingFactorsDto } from './dto/review-case-contributing-factors.dto.js';
import { ReviewCaseRecommendationDto } from './dto/review-case-recommendation.dto.js';
import { ReviewsService } from './reviews.service.js';

@Controller('reviews')
@ApiTags('MPDSR - Case Reviews')
@ApiBearerAuth()
@ApiHeader({
  name: 'x-organization-assignment-id',
  required: true,
  description:
    'UUID of the active organization assignment used to scope this MPDSR action.',
})
@UseGuards(PermissionsGuard)
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @ApiOperation({ summary: 'Start a case review' })
  @Post('cases/:caseId')
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.case_reviews.create')
  startReview(
    @Param('caseId', new ParseUUIDPipe()) caseId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.reviewsService.startReview(caseId, user.id, assignmentId);
  }

  @ApiOperation({ summary: 'Retrieve a case review' })
  @Get('cases/:caseId')
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.case_reviews.read')
  findOne(
    @Param('caseId', new ParseUUIDPipe()) caseId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.reviewsService.findOne(caseId, user.id, assignmentId);
  }

  @ApiOperation({ summary: 'Review case contributing factors in a batch' })
  @Post('cases/:caseId/review-contributing-factors')
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.case_reviews.update')
  reviewContributingFactors(
    @Param('caseId', new ParseUUIDPipe()) caseId: string,
    @Body() dto: ReviewCaseContributingFactorsDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.reviewsService.reviewContributingFactors(
      caseId,
      dto,
      user.id,
      assignmentId,
    );
  }

  @ApiOperation({ summary: 'Review a case recommendation' })
  @Post('cases/:caseId/review-recommendation')
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.case_reviews.update')
  reviewRecommendation(
    @Param('caseId', new ParseUUIDPipe()) caseId: string,
    @Body() dto: ReviewCaseRecommendationDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.reviewsService.reviewRecommendation(
      caseId,
      dto,
      user.id,
      assignmentId,
    );
  }

  @ApiOperation({ summary: 'Review a cause of death' })
  @Post('cases/:caseId/review-cause')
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.case_reviews.update')
  reviewCause(
    @Param('caseId', new ParseUUIDPipe()) caseId: string,
    @Body() dto: ReviewCaseCauseDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.reviewsService.reviewCause(
      caseId,
      dto,
      user.id,
      assignmentId,
    );
  }


  @ApiOperation({ summary: 'Finalize a case review' })
  @Post('cases/:caseId/finalize')
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.case_reviews.finalize')
  finalize(
    @Param('caseId', new ParseUUIDPipe()) caseId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.reviewsService.finalize(caseId, user.id, assignmentId);
  }
}
