import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';

import { CurrentUser } from '../../../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../../../auth/interfaces/authenticated-user.interface.js';
import { RequirePermissions } from '../../../shared/rbac/authorization/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../../shared/rbac/authorization/guards/permissions.guard.js';
import { SystemModule } from '../../../shared/rbac/enum/system-module.enum.js';

import { CreateEscalationMatrixDto } from './dto/create-escalation-matrix.dto.js';
import { UpdateEscalationMatrixDto } from './dto/update-escalation-matrix.dto.js';
import { EscalationMatrixService } from './escalation-matrix.service.js';

@ApiTags('MPDSR Escalation Matrix')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
@Controller('escalation-matrix')
export class EscalationMatrixController {
  constructor(
    private readonly escalationMatrixService: EscalationMatrixService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List escalation matrix entries' })
  @ApiQuery({ name: 'facilityId', required: false })
  @RequirePermissions(SystemModule.PLATFORM, 'platform.escalation_matrix.read')
  findAll(
    @Query('facilityId', new ParseUUIDPipe({ optional: true }))
    facilityId?: string,
  ) {
    return this.escalationMatrixService.findAll(facilityId);
  }

  @Post()
  @ApiOperation({ summary: 'Create an escalation matrix entry for a facility' })
  @RequirePermissions(SystemModule.PLATFORM, 'platform.escalation_matrix.manage')
  create(
    @Body() dto: CreateEscalationMatrixDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.escalationMatrixService.create(dto, user.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update or end an escalation matrix entry' })
  @RequirePermissions(SystemModule.PLATFORM, 'platform.escalation_matrix.manage')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateEscalationMatrixDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.escalationMatrixService.update(id, dto, user.id);
  }
}
