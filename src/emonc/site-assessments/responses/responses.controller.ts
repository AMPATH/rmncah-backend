
import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';

import { ResponsesService } from './responses.service.js';
import { SaveSectionResponsesDto } from './dto/save-section-responses.dto.js';
import { ScoringService } from '../scoring/scoring.service.js';
import { FacilityAssessmentsService } from '../facility-assessments/facility-assessments.service.js';
import { CurrentUser } from '../../../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../../../auth/interfaces/authenticated-user.interface.js';

@Controller('emonc/site-assessments')
export class ResponsesController {
  constructor(
    private readonly responsesService: ResponsesService,
    private readonly scoringService: ScoringService,
    private readonly facilityAssessmentsService: FacilityAssessmentsService,
  ) {}

  // Save and update questionnaire responses
  @Post('facility-assessments/:assessmentId/sections/responses')
  saveSectionResponses(
    @Param('assessmentId', ParseUUIDPipe) assessmentId: string,
    @Body() dto: SaveSectionResponsesDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.responsesService.saveSectionResponses(
      assessmentId,
      dto,
      user.id,
      assignmentId,
    );
  }

  // Get previous responses for a section
  @Get('facility-assessments/:assessmentId/sections/:sectionId/responses')
  findSectionResponses(
    @Param('assessmentId', ParseUUIDPipe) assessmentId: string,
    @Param('sectionId', ParseUUIDPipe) sectionId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.responsesService.findSectionResponses(
      assessmentId,
      sectionId,
      user.id,
      assignmentId,
    );
  }

  // Calculate overall facility assessment score
  @Get('facility-assessments/:assessmentId/score')
  async calculateOverallScore(
    @Param('assessmentId', ParseUUIDPipe) assessmentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    // Authorize access before returning the assessment score.
    await this.facilityAssessmentsService.findOne(
      assessmentId,
      user.id,
      assignmentId,
    );

    return this.scoringService.calculateOverallScore(assessmentId);
  }
}
