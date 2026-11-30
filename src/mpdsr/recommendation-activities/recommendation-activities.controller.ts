import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';

import { memoryStorage } from 'multer';
import { FilesInterceptor } from '@nestjs/platform-express';

import { ApiStandardSuccessResponse } from '../../common/decorators/api-success-response.decorator.js';
import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface.js';
import { RequirePermissions } from '../../shared/rbac/authorization/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../shared/rbac/authorization/guards/permissions.guard.js';
import { SystemModule } from '../../shared/rbac/enum/system-module.enum.js';

import { CreateRecommendationActivityDto } from './dto/create-recommendation-activity.dto.js';
import { SubmitRecommendationCompletionDto } from './dto/submit-recommendation-completion.dto.js';
import { VerifyRecommendationCompletionDto } from './dto/verify-recommendation-completion.dto.js';
import { RecommendationActivityResponseDto } from './dto/responses/recommendation-activity-response.dto.js';
import { RecommendationCompletionSubmissionResponseDto } from './dto/responses/recommendation-completion-submission-response.dto.js';
import { RecommendationCompletionEvidenceDownloadResponseDto } from './dto/responses/recommendation-completion-evidence-download-response.dto.js';
import { RecommendationActivitiesService } from './recommendation-activities.service.js';

@Controller('recommendations')
@ApiTags('MPDSR - Recommendation Activities and Completion')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
export class RecommendationActivitiesController {
  constructor(
    private readonly recommendationActivitiesService: RecommendationActivitiesService,
  ) {}

  @ApiOperation({ summary: 'Record implementation activity for an assignment' })
  @ApiStandardSuccessResponse(RecommendationActivityResponseDto, {
    description: 'Recommendation implementation activity recorded.',
    status: 201,
  })
  @Post('assignments/:assignmentId/activities')
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.recommendations.mark_done')
  createActivity(
    @Param('assignmentId', new ParseUUIDPipe()) assignmentId: string,
    @Body() dto: CreateRecommendationActivityDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') organizationAssignmentId: string,
  ) {
    return this.recommendationActivitiesService.createActivity(
      assignmentId,
      dto,
      user.id,
      organizationAssignmentId,
    );
  }

  @ApiOperation({ summary: 'Retrieve implementation activity history' })
  @ApiStandardSuccessResponse(RecommendationActivityResponseDto, {
    description: 'Recommendation implementation activity history retrieved.',
    isArray: true,
  })
  @Get('assignments/:assignmentId/activities')
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.recommendations.read')
  findActivities(
    @Param('assignmentId', new ParseUUIDPipe()) assignmentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') organizationAssignmentId: string,
  ) {
    return this.recommendationActivitiesService.findActivities(
      assignmentId,
      user.id,
      organizationAssignmentId,
    );
  }

  @ApiOperation({ summary: 'Submit recommendation implementation for verification, optionally with evidence' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['completionSummary'],
      properties: {
        completionSummary: { type: 'string', minLength: 10, maxLength: 10000 },
        files: {
          type: 'array',
          maxItems: 5,
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @ApiStandardSuccessResponse(RecommendationCompletionSubmissionResponseDto, {
    description: 'Recommendation completion submitted for Chair verification, with optional supporting evidence.',
    status: 201,
  })
  @Post('assignments/:assignmentId/completion-submissions')
  @UseInterceptors(
    FilesInterceptor('files', 5, {
      storage: memoryStorage(),
      limits: {
        fileSize: 10 * 1024 * 1024,
        files: 5,
        fields: 1,
        fieldSize: 10 * 1024,
        parts: 6,
      },
    }),
  )
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.recommendations.mark_done')
  submitCompletion(
    @Param('assignmentId', new ParseUUIDPipe()) assignmentId: string,
    @Body() dto: SubmitRecommendationCompletionDto,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') organizationAssignmentId: string,
  ) {
    return this.recommendationActivitiesService.submitCompletion(
      assignmentId,
      dto,
      files,
      user.id,
      organizationAssignmentId,
    );
  }

  @ApiOperation({ summary: 'Retrieve recommendation completion submission history' })
  @ApiStandardSuccessResponse(RecommendationCompletionSubmissionResponseDto, {
    description: 'Recommendation completion submission history retrieved.',
    isArray: true,
  })
  @Get('assignments/:assignmentId/completion-submissions')
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.recommendations.read')
  findCompletionSubmissions(
    @Param('assignmentId', new ParseUUIDPipe()) assignmentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') organizationAssignmentId: string,
  ) {
    return this.recommendationActivitiesService.findCompletionSubmissions(
      assignmentId,
      user.id,
      organizationAssignmentId,
    );
  }

  @ApiOperation({ summary: 'Generate a temporary download URL for completion evidence' })
  @ApiStandardSuccessResponse(RecommendationCompletionEvidenceDownloadResponseDto, {
    description: 'A temporary, authorized evidence download URL was generated.',
  })
  @Get('completion-evidence/:evidenceId/download-url')
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.recommendations.read')
  createEvidenceDownloadUrl(
    @Param('evidenceId', new ParseUUIDPipe()) evidenceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') organizationAssignmentId: string,
  ) {
    return this.recommendationActivitiesService.createEvidenceDownloadUrl(
      evidenceId,
      user.id,
      organizationAssignmentId,
    );
  }

  @ApiOperation({ summary: 'Verify or return a recommendation completion submission' })
  @ApiStandardSuccessResponse(RecommendationCompletionSubmissionResponseDto, {
    description:
      'Completion submission verified or returned by the Facility MPDSR Chair.',
  })
  @Post('completion-submissions/:submissionId/verify')
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.recommendations.approve')
  verifyCompletion(
    @Param('submissionId', new ParseUUIDPipe()) submissionId: string,
    @Body() dto: VerifyRecommendationCompletionDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') organizationAssignmentId: string,
  ) {
    return this.recommendationActivitiesService.verifyCompletion(
      submissionId,
      dto,
      user.id,
      organizationAssignmentId,
    );
  }
}
