
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ActionsService } from './actions.service.js';

import { CreateChallengeActionDto } from './dto/create-challenge-action.dto.js';
import { UpdateChallengeActionDto } from './dto/update-challenge-action.dto.js';
import { SubmitChallengeActionDto } from './dto/submit-challenge-action.dto.js';

import { ChallengeActionStatus } from './enums/challenge-action-status.enum.js';
import { JwtAuthGuard } from '../../../../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../../shared/rbac/roles/guards/roles.guard.js';
import { SystemModule } from '../../../../shared/rbac/enum/system-module.enum.js';
import { Roles } from '../../../../shared/rbac/roles/decorators/roles.decorator.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
  };
}

@Controller('emonc/challenges/actions')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ActionsController {
  constructor(
    private readonly actionsService: ActionsService,
  ) {}

  // COUNTY MENTOR RH: CREATE ACTION
  @Post()
  @Roles(SystemModule.EMONC, 'COUNTY_MENTOR_RH')
  create(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateChallengeActionDto,
  ) {
    return this.actionsService.create(req.user.id, dto);
  }

  // VIEW ACTIONS CREATED BY THE LOGGED-IN USER
  @Get('created-by-me')
  @Roles(
    SystemModule.EMONC,
    'COUNTY_MENTOR_RH',
  )
  findMyCreatedActions(
    @Req() req: AuthenticatedRequest,
  ) {
    return this.actionsService.findMyCreatedActions(
      req.user.id,
    );
  }

  // VIEW ACTIONS ASSIGNED TO THE LOGGED-IN USER
  @Get('assigned-to-me')
  @Roles(
    SystemModule.EMONC,
    'COUNTY_MENTOR_RH',
    'MENTOR',
    'MENTEE',
  )
  findMyAssignedActions(
    @Req() req: AuthenticatedRequest,
  ) {
    return this.actionsService.findMyAssignedActions(
      req.user.id,
    );
  }

  // VIEW ACTIONS FOR A SPECIFIC CHALLENGE
  @Get('challenge/:challengeId')
  @Roles(
    SystemModule.EMONC,
    'COUNTY_MENTOR_RH',
  )
  findByChallenge(
    @Param('challengeId', ParseUUIDPipe) challengeId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.actionsService.findByChallenge(
      challengeId,
      req.user.id,
    );
  }

  // VIEW ONE ACTION
  @Get(':actionId')
  @Roles(
    SystemModule.EMONC,
    'COUNTY_MENTOR_RH',
    'MENTOR',
    'MENTEE',
  )
  findOne(
    @Param('actionId', ParseUUIDPipe) actionId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.actionsService.findOne(
      actionId,
      req.user.id,
    );
  }

  // UPDATE ACTION
  @Patch(':actionId')
  @Roles(
    SystemModule.EMONC,
    'COUNTY_MENTOR_RH',
  )
  update(
    @Param('actionId', ParseUUIDPipe) actionId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateChallengeActionDto,
  ) {
    return this.actionsService.update(
      actionId,
      req.user.id,
      dto,
    );
  }

  // ASSIGNEE: SUBMIT COMPLETED ACTION FOR REVIEW
  @Post(':actionId/submit')
  @Roles(
    SystemModule.EMONC,
    'COUNTY_MENTOR_RH',
    'MENTOR',
    'MENTEE',
  )
  submitForReview(
    @Param('actionId', ParseUUIDPipe) actionId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: SubmitChallengeActionDto,
  ) {
    return this.actionsService.submitForReview(
      actionId,
      req.user.id,
      dto,
    );
  }

  // COUNTY MENTOR RH: REVIEW SUBMITTED ACTION
  @Patch(':actionId/review')
  @Roles(
    SystemModule.EMONC,
    'COUNTY_MENTOR_RH',
  )
  reviewAction(
    @Param('actionId', ParseUUIDPipe) actionId: string,
    @Req() req: AuthenticatedRequest,
    @Body()
    dto: {
      status:
        | ChallengeActionStatus.COMPLETED
        | ChallengeActionStatus.NEEDS_REVISION;
      reviewNotes?: string;
    },
  ) {
    return this.actionsService.reviewAction(
      actionId,
      req.user.id,
      dto.status,
      dto.reviewNotes,
    );
  }
}
