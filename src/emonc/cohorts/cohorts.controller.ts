import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';

import { CohortsService } from './cohorts.service.js';

import { CreateCohortDto } from './dto/create-cohort.dto.js';
import { UpdateCohortDto } from './dto/update-cohort.dto.js';
import { UpdateCohortStatusDto } from './dto/update-cohort-status.dto.js';
import { AddMenteeDto } from './dto/add-mentee.dto.js';
import { CreateTransferRequestDto } from './dto/create-transfer-request.dto.js';
import { ReviewTransferRequestDto } from './dto/review-transfer-request.dto.js';
import { RequirePermissions } from '../../shared/rbac/authorization/decorators/permissions.decorator.js';
import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import { SystemModule } from '../../shared/rbac/enum/system-module.enum.js';
import { PermissionsGuard } from '../../shared/rbac/authorization/guards/permissions.guard.js';
// CHECK these two paths against your project
import { EmailService } from '../../shared/email/email.service.js';
import type { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface.js';

@Controller('emonc/cohorts')
@UseGuards(PermissionsGuard)
export class CohortsController {
  constructor(private readonly cohortsService: CohortsService) {}

  // CREATE COHORT (the logged-in user becomes the mentor)
  @Post()
  create(
    @Body() dto: CreateCohortDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cohortsService.create({ ...dto, mentorId: user.id });
  }

  // GET ALL COHORTS
  @Get()
  findAll() {
    return this.cohortsService.findAll();
  }

  // GET MY COHORTS (must stay above ':id')
  @Get('mine')
  findMine(@CurrentUser() user: AuthenticatedUser) {
    return this.cohortsService.findMine(user.id);
  }

  // MENTEE'S COHORT MEMBERSHIP HISTORY
  @Get('mentees/:menteeId/history')
  findMenteeMembershipHistory(
    @Param('menteeId', ParseUUIDPipe) menteeId: string,
  ) {
    return this.cohortsService.findMenteeMembershipHistory(menteeId);
  }

  // MENTEE REQUESTS A TRANSFER TO ANOTHER MENTOR AT THE SAME FACILITY.
  @Post('transfers')
  createTransferRequest(@Body() dto: CreateTransferRequestDto, @CurrentUser() user: AuthenticatedUser) {
    return this.cohortsService.createTransferRequest(user.id, dto);
  }

  @Get('transfers/mine')
  findMyTransferRequests(@CurrentUser() user: AuthenticatedUser) {
    return this.cohortsService.findMyTransferRequests(user.id);
  }

  // County Mentor RH reviews requests for their assigned county.
  @Get('transfers/county')
  findCountyTransferRequests(@CurrentUser() user: AuthenticatedUser) {
    return this.cohortsService.findCountyTransferRequests(user.id);
  }

  @Patch('transfers/:id/review')
  reviewTransferRequest(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewTransferRequestDto, @CurrentUser() user: AuthenticatedUser) {
    return this.cohortsService.reviewTransferRequest(id, user.id, dto);
  }

  // GET ONE COHORT
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.cohortsService.findOne(id);
  }

  // UPDATE COHORT DETAILS
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCohortDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.cohortsService.assertOwner(id, user.id);
    return this.cohortsService.update(id, dto, user.id);
  }

  // UPDATE COHORT STATUS
  @Patch(':id/status')
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCohortStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.cohortsService.assertOwner(id, user.id);
    return this.cohortsService.updateStatus(id, dto.status, user.id);
  }

  // ADD MENTEE TO COHORT
  @Post(':id/mentees')
  @RequirePermissions(SystemModule.EMONC, 'emonc.mentees.invite')
  addMentee(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddMenteeDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cohortsService.addMentee(id, dto, user.id);
  }

  // GET MENTEES IN A COHORT
  @Get(':id/mentees')
  async findCohortMentees(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.cohortsService.assertOwner(id, user.id);
    return this.cohortsService.findCohortMentees(id);
  }

  // PAUSE A MENTEE'S MEMBERSHIP
  @Patch(':id/mentees/:menteeId/pause')
  async pauseMentee(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('menteeId', ParseUUIDPipe) menteeId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.cohortsService.assertOwner(id, user.id);
    return this.cohortsService.pauseMentee(id, menteeId, user.id);
  }

  // RESUME A MENTEE'S MEMBERSHIP
  @Patch(':id/mentees/:menteeId/resume')
  async resumeMentee(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('menteeId', ParseUUIDPipe) menteeId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.cohortsService.assertOwner(id, user.id);
    return this.cohortsService.resumeMentee(id, menteeId, user.id);
  }

  // REMOVE A MENTEE FROM A COHORT
  @Patch(':id/mentees/:menteeId/remove')
  async removeMentee(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('menteeId', ParseUUIDPipe) menteeId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.cohortsService.assertOwner(id, user.id);
    return this.cohortsService.removeMentee(id, menteeId, user.id);
  }
}