
import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import { MenteesService } from './mentees.service.js';
import { CreateMenteeDto } from './dto/create-mentee.dto.js';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface.js';

import { AccountStatus } from '../../shared/users/enum/users.enum.js';

@Controller('emonc/mentees')
@UseGuards(JwtAuthGuard)
export class MenteesController {
  constructor(
    private readonly menteesService: MenteesService,
  ) {}

  /**
   * County Mentor RH creates a Mentee account.
   */
  @Post()
  create(
    @Body() createMenteeDto: CreateMenteeDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.menteesService.create(
      createMenteeDto,
      user.id,
      assignmentId,
    );
  }

  /**
   * Get all mentees with filtering and pagination.
   */
  @Get()
  findAll(
    @Query('search') search?: string,
    @Query('status') status?: AccountStatus,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.menteesService.findAll({
      search,
      status,
      page: Number(page) || 1,
      limit: Number(limit) || 20,
    });
  }

  /**
   * Get mentee statistics.
   */
  @Get('statistics')
  getStatistics() {
    return this.menteesService.getStatistics();
  }

  /**
   * Get eligible active mentees.
   */
  @Get('eligible')
  findEligible() {
    return this.menteesService.findEligible();
  }

  /**
   * Get the logged-in mentee's assigned learning modules.
   */
  @Get('me/learning')
  getMyLearning(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.menteesService.getMyLearning(user.id);
  }

  /**
   * Get learning materials for one of the logged-in mentee's unlocked sections.
   */
  @Get('me/learning/sections/:sectionId/materials')
  getMySectionMaterials(
    @Param('sectionId', new ParseUUIDPipe({ version: '4' })) sectionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.menteesService.getMySectionMaterials(user.id, sectionId);
  }

  /**
   * Get the logged-in mentee's personal dashboard.
   */
  @Get('me/dashboard')
  getMyDashboard(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.menteesService.getMyDashboard(user.id);
  }

  /**
   * Get one mentee by ID.
   */
  @Get(':id')
  findOne(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.menteesService.findOne(id);
  }
}
