
import {
  Body,
  Controller,
  Delete,
  Headers,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';

import { FacilityAssessmentsService } from './facility-assessments.service.js';
import { CurrentUser } from '../../../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../../../auth/interfaces/authenticated-user.interface.js';

@Controller('emonc/site-assessments/facility-assessments')
export class FacilityAssessmentsController {
  constructor(
    private readonly facilityAssessmentsService: FacilityAssessmentsService,
  ) {}

  /**
   * Start a new assessment for a facility assigned to the authenticated Mentor.
   */
  @Post()
  createDraft(
    @Body('facilityId', ParseUUIDPipe) facilityId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.facilityAssessmentsService.createDraft(
      facilityId,
      user.id,
      assignmentId,
    );
  }

  /**
   * Retrieve an assessment belonging to the authenticated Mentor's facility.
   */
  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.facilityAssessmentsService.findOne(
      id,
      user.id,
      assignmentId,
    );
  }

  /**
   * Retrieve assessment history for an assigned facility.
   */
  @Get('facility/:facilityId')
  findByFacility(
    @Param('facilityId', ParseUUIDPipe) facilityId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.facilityAssessmentsService.findByFacility(
      facilityId,
      user.id,
      assignmentId,
    );
  }

  /**
   * Delete an unfinished draft assessment.
   * Authorization is checked against the assessment's facility.
   */
  @Delete(':id')
  deleteDraft(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.facilityAssessmentsService.deleteDraft(
      id,
      user.id,
      assignmentId,
    );
  }

  /**
   * Submit a completed draft assessment.
   * Only the assigned active EmONC Mentor may submit it.
   */
  @Post(':id/submit')
  submitAssessment(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.facilityAssessmentsService.submitAssessment(
      id,
      user.id,
      assignmentId,
    );
  }
}
