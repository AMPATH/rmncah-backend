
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
  create(
    @Body() dto: CreateFindingDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.findingsService.create(dto, user.id, assignmentId);
  }

  // Get all findings for a facility assessment
  @Get('assessment/:assessmentId')
  findByAssessment(
    @Param('assessmentId', ParseUUIDPipe) assessmentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.findingsService.findByAssessment(assessmentId, user.id, assignmentId);
  }

  // Get one finding
  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.findingsService.findOne(id, user.id, assignmentId);
  }

  // Update finding details
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFindingDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.findingsService.update(id, dto, user.id, assignmentId);
  }

  // Mark finding as addressed
  @Patch(':id/address')
  markAsAddressed(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.findingsService.markAsAddressed(id, user.id, assignmentId);
  }
}
