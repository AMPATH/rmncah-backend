
import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Headers,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';

import { TrainingNeedsService } from './training-needs.service.js';

import { CreateTrainingNeedsAssessmentDto } from './dto/create-training-needs-assessment.dto.js';
import { CreateTrainingNeedsItemDto } from './dto/create-training-needs-item.dto.js';
import { UpdateTrainingNeedsItemDto } from './dto/update-training-needs-item.dto.js';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';
import type { AuthenticatedUser } from '../../../auth/interfaces/authenticated-user.interface.js';
import { CurrentUser } from '../../../auth/decorators/current-user.decorator.js';
import { PermissionsGuard } from '../../../shared/rbac/authorization/guards/permissions.guard.js';
import { RequirePermissions } from '../../../shared/rbac/authorization/decorators/permissions.decorator.js';
import { SystemModule } from '../../../shared/rbac/enum/system-module.enum.js';

@Controller('emonc/site-assessments/training-needs')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class TrainingNeedsController {
  constructor(
    private readonly trainingNeedsService: TrainingNeedsService,
  ) {}

  // CREATE TRAINING NEEDS ASSESSMENT
  @Post()
  @RequirePermissions(SystemModule.EMONC, 'emonc.site_assessments.create')
  create(
    @Body() dto: CreateTrainingNeedsAssessmentDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id')
    organizationAssignmentId: string,
  ) {
    return this.trainingNeedsService.create(
      dto,
      user.id,
      organizationAssignmentId,
    );
  }

  // FIND BY FACILITY ASSESSMENT
  @Get('facility-assessment/:facilityAssessmentId')
  @RequirePermissions(SystemModule.EMONC, 'emonc.site_assessments.read')
  findByFacilityAssessment(
    @Param('facilityAssessmentId', ParseUUIDPipe)
    facilityAssessmentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id')
    organizationAssignmentId: string,
  ) {
    return this.trainingNeedsService.findByFacilityAssessment(
      facilityAssessmentId,
      user.id,
      organizationAssignmentId,
    );
  }

  // FIND BY TRAINING NEEDS ASSESSMENT ID
  @Get(':id')
  @RequirePermissions(SystemModule.EMONC, 'emonc.site_assessments.read')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id')
    organizationAssignmentId: string,
  ) {
    return this.trainingNeedsService.findOne(
      id,
      user.id,
      organizationAssignmentId,
    );
  }

  // ADD RECOMMENDATION ITEM
  @Post(':id/items')
  @RequirePermissions(SystemModule.EMONC, 'emonc.site_assessments.update')
  createItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateTrainingNeedsItemDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id')
    organizationAssignmentId: string,
  ) {
    return this.trainingNeedsService.createItem(
      id,
      dto,
      user.id,
      organizationAssignmentId,
    );
  }

  // UPDATE RECOMMENDATION ITEM
  @Patch(':id/items/:itemId')
  @RequirePermissions(SystemModule.EMONC, 'emonc.site_assessments.update')
  updateItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateTrainingNeedsItemDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id')
    organizationAssignmentId: string,
  ) {
    return this.trainingNeedsService.updateItem(
      id,
      itemId,
      dto,
      user.id,
      organizationAssignmentId,
    );
  }

  // SUBMIT TRAINING NEEDS ASSESSMENT
  @Post(':id/submit')
  @RequirePermissions(SystemModule.EMONC, 'emonc.site_assessments.update')
  submit(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id')
    organizationAssignmentId: string,
  ) {
    return this.trainingNeedsService.submit(
      id,
      user.id,
      organizationAssignmentId,
    );
  }
}
