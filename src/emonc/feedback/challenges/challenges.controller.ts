
import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

import type { Request } from 'express';

import { ChallengesService } from './challenges.service.js';

import { CreateChallengeDto } from './dto/create-challenge.dto.js';
import { UpdateChallengeDto } from './dto/update-challenge.dto.js';
import { ReviewChallengeDto } from './dto/review-challenge.dto.js';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../shared/rbac/roles/guards/roles.guard.js';
import { Roles } from '../../../shared/rbac/roles/decorators/roles.decorator.js';
import { SystemModule } from '../../../shared/rbac/enum/system-module.enum.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@Controller('emonc/challenges')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ChallengesController {
  constructor(
    private readonly challengesService: ChallengesService,
  ) {}

  // POST /api/emonc/challenges
  // Mentor or Mentee reports a challenge.

  @Post()
  @Roles(SystemModule.EMONC, 'MENTOR', 'MENTEE')
  async create(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateChallengeDto,
  ) {
    return this.challengesService.create(
      req.user.id,
      dto,
    );
  }

  // GET /api/emonc/challenges/mine
  // Retrieve the authenticated user's challenges.

  @Get('mine')
  @Roles(SystemModule.EMONC, 'MENTOR', 'MENTEE')
  async findMyChallenges(
    @Req() req: AuthenticatedRequest,
  ) {
    return this.challengesService.findMyChallenges(
      req.user.id,
    );
  }

  // GET /api/emonc/challenges/mine/:id
  // Retrieve one challenge submitted by the authenticated user.

  @Get('mine/:id')
  @Roles(SystemModule.EMONC, 'MENTOR', 'MENTEE')
  async findMyChallengeById(
    @Param('id') challengeId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.challengesService.findMyChallengeById(
      challengeId,
      req.user.id,
    );
  }

  // PATCH /api/emonc/challenges/:id
  // Reporter can update own challenge while REPORTED.

  @Patch(':id')
  @Roles(SystemModule.EMONC, 'MENTOR', 'MENTEE')
  async updateOwnChallenge(
    @Param('id') challengeId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateChallengeDto,
  ) {
    return this.challengesService.updateOwnChallenge(
      challengeId,
      req.user.id,
      dto,
    );
  }

  // GET /api/emonc/challenges/county
  // County Mentor RH views challenges in assigned counties.

  @Get('county')
  @Roles(SystemModule.EMONC, 'COUNTY_MENTOR_RH')
  async findCountyChallenges(
    @Req() req: AuthenticatedRequest,
  ) {
    return this.challengesService.findCountyChallenges(
      req.user.id,
    );
  }

  // GET /api/emonc/challenges/county/:id
  // Retrieve one challenge within the assigned county.

  @Get('county/:id')
  @Roles(SystemModule.EMONC, 'COUNTY_MENTOR_RH')
  async findCountyChallengeById(
    @Param('id') challengeId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.challengesService.findCountyChallengeById(
      challengeId,
      req.user.id,
    );
  }

  // PATCH /api/emonc/challenges/county/:id/review
  // County Mentor RH reviews and updates challenge status.

  @Patch('county/:id/review')
  @Roles(SystemModule.EMONC, 'COUNTY_MENTOR_RH')
  async reviewChallenge(
    @Param('id') challengeId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: ReviewChallengeDto,
  ) {
    return this.challengesService.reviewChallenge(
      challengeId,
      req.user.id,
      dto,
    );
  }
}
