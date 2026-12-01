
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';

import { ResponsesService } from './responses.service.js';
import { SaveSectionResponsesDto } from './dto/save-section-responses.dto.js';
import { ScoringService } from '../scoring/scoring.service.js';

@Controller('emonc/site-assessments')
export class ResponsesController {
  constructor(
    private readonly responsesService: ResponsesService,
    private readonly scoringService: ScoringService,
  ) {}

  // Save and update questionnaire responses
  @Post('facility-assessments/:assessmentId/sections/responses')
  saveSectionResponses(
    @Param('assessmentId', ParseUUIDPipe) assessmentId: string,
    @Body() dto: SaveSectionResponsesDto,
  ) {
    return this.responsesService.saveSectionResponses(
      assessmentId,
      dto,
    );
  }

  // Get previous responses for a section
  @Get('facility-assessments/:assessmentId/sections/:sectionId/responses')
  findSectionResponses(
    @Param('assessmentId', ParseUUIDPipe) assessmentId: string,
    @Param('sectionId', ParseUUIDPipe) sectionId: string,
  ) {
    return this.responsesService.findSectionResponses(
      assessmentId,
      sectionId,
    );
  }

  // Calculate overall facility assessment score
  @Get('facility-assessments/:assessmentId/score')
  calculateOverallScore(
    @Param('assessmentId', ParseUUIDPipe) assessmentId: string,
  ) {
    return this.scoringService.calculateOverallScore(assessmentId);
  }
}
