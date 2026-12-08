
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

import type { Request } from 'express';
import type { AuthenticatedUser } from '../../../auth/interfaces/authenticated-user.interface.js';

import { CohortModuleAssignmentsService } from './cohort-module-assignments.service.js';
import { AssignModuleDto } from './dto/assign-module.dto.js';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../shared/rbac/roles/guards/roles.guard.js';
import { Roles } from '../../../shared/rbac/roles/decorators/roles.decorator.js';

import { SystemModule } from '../../../shared/rbac/enum/system-module.enum.js';
import { EmoncRole } from '../../../shared/enums/emonc-role.enum.js';

interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser;
}

@Controller('emonc/cohort-module-assignments')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(SystemModule.EMONC, EmoncRole.MENTOR)
export class CohortModuleAssignmentsController {
  constructor(
    private readonly cohortModuleAssignmentsService: CohortModuleAssignmentsService,
  ) {}

  // View all published modules available for cohort assignment
  @Get('published-modules')
  findPublishedModules() {
    return this.cohortModuleAssignmentsService.findPublishedModules();
  }

  // Assign a published module to the mentor's cohort
  @Post(':cohortId/modules')
  assignModule(
    @Param('cohortId', ParseUUIDPipe) cohortId: string,
    @Body() assignModuleDto: AssignModuleDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.cohortModuleAssignmentsService.assignModule(
      cohortId,
      assignModuleDto.trainingModuleId,
      request.user.id,
    );
  }

  // View modules assigned to a cohort owned by the authenticated mentor
  @Get(':cohortId/modules')
  findByCohort(
    @Param('cohortId', ParseUUIDPipe) cohortId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.cohortModuleAssignmentsService.findByCohort(
      cohortId,
      request.user.id,
    );
  }

  // Remove a module assignment from the mentor's cohort
  @Delete(':cohortId/modules/:assignmentId')
  removeAssignment(
    @Param('cohortId', ParseUUIDPipe) cohortId: string,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.cohortModuleAssignmentsService.removeAssignment(
      cohortId,
      assignmentId,
      request.user.id,
    );
  }
}
