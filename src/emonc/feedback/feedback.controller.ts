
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

import { FeedbackService } from './feedback.service.js';

import { CreateFeedbackDto } from './dto/create-feedback.dto.js';
import { UpdateFeedbackDto } from './dto/update-feedback.dto.js';
import { ReviewFeedbackDto } from './dto/review-feedback.dto.js';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../shared/rbac/roles/guards/roles.guard.js';
import { Roles } from '../../shared/rbac/roles/decorators/roles.decorator.js';
import { SystemModule } from '../../shared/rbac/enum/system-module.enum.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@Controller('emonc/feedback')
@UseGuards(JwtAuthGuard, RolesGuard)
export class FeedbackController {
  constructor(
    private readonly feedbackService: FeedbackService,
  ) {}

  // POST /api/emonc/feedback
  // Mentor or Mentee submits feedback.

  @Post()
  @Roles(SystemModule.EMONC, 'MENTOR', 'MENTEE')
  async create(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateFeedbackDto,
  ) {
    return this.feedbackService.create(
      req.user.id,
      dto,
    );
  }

  // GET /api/emonc/feedback/mine
  // Retrieve the authenticated user's feedback.

  @Get('mine')
  @Roles(SystemModule.EMONC, 'MENTOR', 'MENTEE')
  async findMyFeedback(
    @Req() req: AuthenticatedRequest,
  ) {
    return this.feedbackService.findMyFeedback(
      req.user.id,
    );
  }

  // PATCH /api/emonc/feedback/:id
  // Submitter can update own feedback while SUBMITTED.

  @Patch(':id')
  @Roles(SystemModule.EMONC, 'MENTOR', 'MENTEE')
  async updateOwnFeedback(
    @Param('id') feedbackId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateFeedbackDto,
  ) {
    return this.feedbackService.updateOwnFeedback(
      feedbackId,
      req.user.id,
      dto,
    );
  }

  // GET /api/emonc/feedback/county
  // County Mentor RH views feedback in assigned county.

  @Get('county')
  @Roles(SystemModule.EMONC, 'COUNTY_MENTOR_RH')
  async findCountyFeedback(
    @Req() req: AuthenticatedRequest,
  ) {
    return this.feedbackService.findCountyFeedback(
      req.user.id,
    );
  }

  // GET /api/emonc/feedback/county/:id

  @Get('county/:id')
  @Roles(SystemModule.EMONC, 'COUNTY_MENTOR_RH')
  async findCountyFeedbackById(
    @Param('id') feedbackId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.feedbackService.findCountyFeedbackById(
      feedbackId,
      req.user.id,
    );
  }

  // PATCH /api/emonc/feedback/county/:id/review
  // County Mentor RH reviews or responds.

  @Patch('county/:id/review')
  @Roles(SystemModule.EMONC, 'COUNTY_MENTOR_RH')
  async reviewFeedback(
    @Param('id') feedbackId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: ReviewFeedbackDto,
  ) {
    return this.feedbackService.reviewFeedback(
      feedbackId,
      req.user.id,
      dto,
    );
  }

  // PATCH /api/emonc/feedback/county/:id/close

  @Patch('county/:id/close')
  @Roles(SystemModule.EMONC, 'COUNTY_MENTOR_RH')
  async closeFeedback(
    @Param('id') feedbackId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.feedbackService.closeFeedback(
      feedbackId,
      req.user.id,
    );
  }
}
