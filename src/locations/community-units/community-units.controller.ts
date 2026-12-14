import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Delete,
  Param,
  Query,
  ParseUUIDPipe,
  Req,
  UseGuards,
  Headers,
} from '@nestjs/common';

import { CommunityUnitsService } from './community-units.service.js';

import { CreateCommunityUnitDto } from './dto/create-community-unit.dto.js';
import { UpdateCommunityUnitDto } from './dto/update-community-unit.dto.js';
import { ListCommunityUnitsQueryDto } from './dto/list-community-units-query.dto.js';

import { PermissionsGuard } from '../../shared/rbac/authorization/guards/permissions.guard.js';
import { RequirePermissions } from '../../shared/rbac/authorization/decorators/permissions.decorator.js';
import { SystemModule } from '../../shared/rbac/enum/system-module.enum.js';

import { AuditService } from '../../shared/audit/audit.service.js';
import { AuditModule } from '../../shared/audit/enums/audit-module.enum.js';
import { AuditAction } from '../../shared/audit/enums/audit-action.enum.js';

interface AuthenticatedRequest {
  user: { id: string };
}

@Controller('community-units')
@ApiTags('Locations - Community Units')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
export class CommunityUnitsController {
  constructor(
    private readonly communityUnitsService: CommunityUnitsService,
    private readonly auditService: AuditService,
  ) {}

  private audit(
    actorUserId: string,
    action: AuditAction,
    entityId: string,
    description: string,
    beforeValues?: Record<string, unknown>,
    afterValues?: Record<string, unknown>,
  ) {
    return this.auditService.recordSafe({
      module: AuditModule.PLATFORM,
      action,
      entityType: 'CommunityUnit',
      entityId,
      actorUserId,
      description,
      beforeValues,
      afterValues,
    });
  }

  @ApiOperation({ summary: 'Create a community unit' })
  @RequirePermissions(SystemModule.PLATFORM, 'platform.community_units.create')
  @Post()
  async create(
    @Body() dto: CreateCommunityUnitDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const unit = await this.communityUnitsService.create(dto);

    await this.audit(
      request.user.id,
      AuditAction.CREATED,
      unit.id,
      'Created Community Unit',
      undefined,
      {
        name: unit.name,
        code: unit.code,
        facilityId: unit.facilityId,
        isActive: unit.isActive,
      },
    );

    return unit;
  }

  @ApiOperation({ summary: 'Retrieve community units' })
  @RequirePermissions(SystemModule.PLATFORM, 'platform.community_units.read')
  @Get()
  findAll(@Query() query: ListCommunityUnitsQueryDto) {
    return this.communityUnitsService.findAll(query);
  }

  @ApiOperation({
    summary: 'Retrieve community units available to the MPDSR user',
  })
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.community_units.read')
  @Get('mpdsr')
  findAllForMpdsr(
    @Query() query: ListCommunityUnitsQueryDto,
    @Req() request: AuthenticatedRequest,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.communityUnitsService.findAllForMpdsr(
      query,
      request.user.id,
      assignmentId,
    );
  }

  @ApiOperation({ summary: 'Retrieve a specific community unit' })
  @RequirePermissions(SystemModule.PLATFORM, 'platform.community_units.read')
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.communityUnitsService.findOne(id);
  }

  @ApiOperation({ summary: 'Update a community unit' })
  @RequirePermissions(SystemModule.PLATFORM, 'platform.community_units.update')
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCommunityUnitDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const before = await this.communityUnitsService.findOne(id);
    const updated = await this.communityUnitsService.update(id, dto);

    let action: AuditAction = AuditAction.UPDATED;
    let description = 'Updated Community Unit';

    if (before.isActive && !updated.isActive) {
      action = AuditAction.DEACTIVATED;
      description = 'Deactivated Community Unit';
    } else if (!before.isActive && updated.isActive) {
      action = AuditAction.RESTORED;
      description = 'Reactivated Community Unit';
    }

    await this.audit(
      request.user.id,
      action,
      id,
      description,
      {
        name: before.name,
        code: before.code,
        facilityId: before.facilityId,
        isActive: before.isActive,
      },
      {
        name: updated.name,
        code: updated.code,
        facilityId: updated.facilityId,
        isActive: updated.isActive,
      },
    );

    return updated;
  }

  @ApiOperation({ summary: 'Delete a community unit' })
  @RequirePermissions(SystemModule.PLATFORM, 'platform.community_units.delete')
  @Delete(':id')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const before = await this.communityUnitsService.findOne(id);
    const result = await this.communityUnitsService.remove(id);

    await this.audit(
      request.user.id,
      AuditAction.DELETED,
      id,
      'Soft-deleted Community Unit',
      {
        name: before.name,
        code: before.code,
        facilityId: before.facilityId,
        isActive: before.isActive,
      },
      { deleted: true },
    );

    return result;
  }
}
