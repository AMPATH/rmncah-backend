
import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';

import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import type { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface.js';

import { MentorsService } from './mentors.service.js';
import { CreateMentorDto } from './dto/create-mentor.dto.js';
import { UpdateMentorDto } from './dto/update-mentor.dto.js';

@Controller('mentors')
@UseGuards(JwtAuthGuard)
export class MentorsController {
  constructor(
    private readonly mentorsService: MentorsService,
  ) {}

  @Post()
  create(
    @Body() createMentorDto: CreateMentorDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.mentorsService.create(
      createMentorDto,
      user.id,
      assignmentId,
    );
  }

  @Get()
  findAll() {
    return this.mentorsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.mentorsService.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateMentorDto: UpdateMentorDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.mentorsService.update(id, updateMentorDto, user.id);
  }

  @Patch(':id/deactivate')
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.mentorsService.deactivate(id, user.id);
  }
}
