
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';

import { FindingsService } from './findings.service.js';
import { CreateFindingDto } from './dto/create-finding.dto.js';
import { UpdateFindingDto } from './dto/update-finding.dto.js';

@Controller('emonc/site-assessments/findings')
export class FindingsController {
  constructor(
    private readonly findingsService: FindingsService,
  ) {}

  // Create a manual finding
  @Post()
  create(@Body() dto: CreateFindingDto) {
    return this.findingsService.create(dto);
  }

  // Get all findings for a facility assessment
  @Get('assessment/:assessmentId')
  findByAssessment(
    @Param('assessmentId', ParseUUIDPipe) assessmentId: string,
  ) {
    return this.findingsService.findByAssessment(assessmentId);
  }

  // Get one finding
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.findingsService.findOne(id);
  }

  // Update finding details
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFindingDto,
  ) {
    return this.findingsService.update(id, dto);
  }

  // Mark finding as addressed
  @Patch(':id/address')
  markAsAddressed(@Param('id', ParseUUIDPipe) id: string) {
    return this.findingsService.markAsAddressed(id);
  }
}
