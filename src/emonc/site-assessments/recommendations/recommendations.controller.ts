import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';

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
  create(@Body() dto: CreateRecommendationDto) {
    return this.recommendationsService.create(dto);
  }

  // Get all recommendations linked to a finding
  @Get('finding/:findingId')
  findByFinding(
    @Param('findingId', ParseUUIDPipe) findingId: string,
  ) {
    return this.recommendationsService.findByFinding(findingId);
  }

  // Get all recommendations belonging to a facility assessment
  @Get('assessment/:assessmentId')
  findByAssessment(
    @Param('assessmentId', ParseUUIDPipe) assessmentId: string,
  ) {
    return this.recommendationsService.findByAssessment(assessmentId);
  }

  // Get one recommendation
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.recommendationsService.findOne(id);
  }

  // Update recommendation details
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRecommendationDto,
  ) {
    return this.recommendationsService.update(id, dto);
  }

  // Update recommendation status
  @Patch(':id/status')
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRecommendationStatusDto,
  ) {
    return this.recommendationsService.updateStatus(id, dto.status);
  }
}