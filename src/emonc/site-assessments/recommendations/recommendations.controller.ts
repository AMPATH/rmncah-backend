import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Headers,
} from '@nestjs/common';

import { CurrentUser } from '../../../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../../../auth/interfaces/authenticated-user.interface.js';
import { RecommendationsService } from './recommendations.service.js';

import { CreateRecommendationDto } from './dto/create-recommendation.dto.js';
import { UpdateRecommendationDto } from './dto/update-recommendation.dto.js';
import { UpdateRecommendationStatusDto } from './dto/update-recommendation-status.dto.js';


@Controller('emonc/site-assessments/recommendations')
export class RecommendationsController {
  constructor(
    private readonly recommendationsService: RecommendationsService,
  ) {}

  // Create a recommendation for a finding
  @Post()
  create(
    @Body() dto: CreateRecommendationDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.recommendationsService.create(dto, user.id, assignmentId);
  }

  // Get all recommendations linked to a finding
  @Get('finding/:findingId')
  findByFinding(
    @Param('findingId', ParseUUIDPipe) findingId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.recommendationsService.findByFinding(findingId, user.id, assignmentId);
  }

  // Get all recommendations belonging to a facility assessment
  @Get('assessment/:assessmentId')
  findByAssessment(
    @Param('assessmentId', ParseUUIDPipe) assessmentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.recommendationsService.findByAssessment(assessmentId, user.id, assignmentId);
  }

  // Get one recommendation
  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.recommendationsService.findOne(id, user.id, assignmentId);
  }

  // Update recommendation details
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRecommendationDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.recommendationsService.update(id, dto, user.id, assignmentId);
  }

  // Update recommendation status
  @Patch(':id/status')
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRecommendationStatusDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.recommendationsService.updateStatus(id, dto.status, user.id, assignmentId);
  }
}