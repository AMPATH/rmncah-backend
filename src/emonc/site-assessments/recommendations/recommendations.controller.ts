import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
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
  create(@Body() dto: CreateRecommendationDto, @Req() req: any) {
    return this.recommendationsService.create(
      dto,
      req.user?.id ?? req.user?.userId ?? null,
    );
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
    @Req() req: any,
  ) {
    return this.recommendationsService.update(
      id,
      dto,
      req.user?.id ?? req.user?.userId ?? null,
    );
  }

  // Update recommendation status
  @Patch(':id/status')
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRecommendationStatusDto,
    @Req() req: any,
  ) {
    return this.recommendationsService.updateStatus(
      id,
      dto.status,
      req.user?.id ?? req.user?.userId ?? null,
    );
  }
}