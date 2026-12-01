
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';

import { FacilityAssessmentsService } from './facility-assessments.service.js';

@Controller('emonc/site-assessments/facility-assessments')
export class FacilityAssessmentsController {
  constructor(
    private readonly facilityAssessmentsService: FacilityAssessmentsService,
  ) {}

  // Start a new facility assessment
  @Post()
  createDraft(
    @Body('facilityId', ParseUUIDPipe) facilityId: string,
  ) {
    return this.facilityAssessmentsService.createDraft(facilityId);
  }

  // Retrieve an assessment by ID
  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.facilityAssessmentsService.findOne(id);
  }

  // Retrieve all assessments for a facility
  @Get('facility/:facilityId')
  findByFacility(
    @Param('facilityId', ParseUUIDPipe) facilityId: string,
  ) {
    return this.facilityAssessmentsService.findByFacility(facilityId);
  }

  // Submit a completed assessment
  @Post(':id/submit')
  submitAssessment(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.facilityAssessmentsService.submitAssessment(id);
  }
}
