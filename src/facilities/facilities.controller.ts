import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Query,
  ParseUUIDPipe,
  Req,
  UseGuards,
  Headers,
} from '@nestjs/common';

import { FacilitiesService } from './facilities.service.js';

import { CreateFacilityDto } from './dto/create-facility.dto.js';
import { UpdateFacilityDto } from './dto/update-facility.dto.js';
import { DeactivateFacilityDto } from './dto/deactivate-facility.dto.js';
import { ListFacilitiesQueryDto } from './dto/list-facilities-query.dto.js';

import { PermissionsGuard } from '../shared/rbac/authorization/guards/permissions.guard.js';
import { RequirePermissions } from '../shared/rbac/authorization/decorators/permissions.decorator.js';
import { SystemModule } from '../shared/rbac/enum/system-module.enum.js';

import { AuditService } from '../shared/audit/audit.service.js';
import { AuditModule } from '../shared/audit/enums/audit-module.enum.js';
import { AuditAction } from '../shared/audit/enums/audit-action.enum.js';

interface AuthenticatedRequest {
  user: { id: string };
}

@Controller('facilities')
@ApiTags('Facilities')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
export class FacilitiesController {
  constructor(
    private readonly facilitiesService: FacilitiesService,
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
      entityType: 'Facility',
      entityId,
      actorUserId,
      description,
      beforeValues,
      afterValues,
    });
  }

  @ApiOperation({ summary: 'Create a facility' })
  @RequirePermissions(SystemModule.PLATFORM, 'platform.facilities.create')
  @Post()
  async create(
    @Body() dto: CreateFacilityDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const facility = await this.facilitiesService.create(dto);

    await this.audit(
      request.user.id,
      AuditAction.CREATED,
      facility.id,
      'Created facility',
      undefined,
      {
        name: facility.name,
        mflCode: facility.mflCode,
        subCountyId: facility.subCountyId,
        isActive: facility.isActive,
      },
    );

    return facility;
  }

  @ApiOperation({ summary: 'Retrieve facilities' })
  @RequirePermissions(SystemModule.PLATFORM, 'platform.facilities.read')
  @Get()
  findAll(@Query() query: ListFacilitiesQueryDto) {
    return this.facilitiesService.findAll(query);
  }

  @ApiOperation({ summary: 'Retrieve facilities available to the MPDSR user' })
  @RequirePermissions(SystemModule.MPDSR, 'mpdsr.facilities.read')
  @Get('mpdsr')
  findAllForMpdsr(
    @Query() query: ListFacilitiesQueryDto,
    @Req() req: AuthenticatedRequest,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.facilitiesService.findAllForMpdsr(
      query,
      req.user.id,
      assignmentId,
    );
  }

  @ApiOperation({ summary: 'Retrieve facilities available to the EmONC user' })
  @RequirePermissions(SystemModule.EMONC, 'emonc.facilities.read')
  @Get('emonc')
  findAllForEmonc(
    @Query() query: ListFacilitiesQueryDto,
    @Req() req: AuthenticatedRequest,
    @Headers('x-organization-assignment-id') assignmentId: string,
  ) {
    return this.facilitiesService.findAllForEmonc(
      query,
      req.user.id,
      assignmentId,
    );
  }

  @ApiOperation({ summary: 'Retrieve a specific facility' })
  @RequirePermissions(SystemModule.PLATFORM, 'platform.facilities.read')
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.facilitiesService.findOne(id);
  }

  @ApiOperation({ summary: 'Preview the impact of deactivating a facility' })
  @RequirePermissions(SystemModule.PLATFORM, 'platform.facilities.read')
  @Get(':id/deactivation-impact')
  getDeactivationImpact(@Param('id', ParseUUIDPipe) id: string) {
    return this.facilitiesService.getDeactivationImpact(id);
  }

  @ApiOperation({ summary: 'Deactivate a facility after reviewing its impact' })
  @RequirePermissions(SystemModule.PLATFORM, 'platform.facilities.deactivate')
  @Patch(':id/deactivate')
  async deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeactivateFacilityDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.facilitiesService.deactivate(
      id,
      dto.confirm === true,
    );

    if (result.message === 'Facility deactivated successfully') {
      await this.audit(
        request.user.id,
        AuditAction.DEACTIVATED,
        id,
        'Deactivated facility',
        { isActive: true },
        { isActive: false },
      );
    }

    return result;
  }

  @ApiOperation({ summary: 'Activate a facility' })
  @RequirePermissions(SystemModule.PLATFORM, 'platform.facilities.activate')
  @Patch(':id/activate')
  async activate(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.facilitiesService.activate(id);

    if (result.message === 'Facility activated successfully') {
      await this.audit(
        request.user.id,
        AuditAction.RESTORED,
        id,
        'Activated facility',
        { isActive: false },
        { isActive: true },
      );
    }

    return result;
  }

  @ApiOperation({ summary: 'Update a facility' })
  @RequirePermissions(SystemModule.PLATFORM, 'platform.facilities.update')
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFacilityDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const before = await this.facilitiesService.findOne(id);
    const updated = await this.facilitiesService.update(id, dto);

    await this.audit(
      request.user.id,
      AuditAction.UPDATED,
      id,
      'Updated facility',
      {
        name: before.name,
        mflCode: before.mflCode,
        subCountyId: before.subCountyId,
        level: before.level,
        type: before.type,
        ownership: before.ownership,
      },
      {
        name: updated.name,
        mflCode: updated.mflCode,
        subCountyId: updated.subCountyId,
        level: updated.level,
        type: updated.type,
        ownership: updated.ownership,
      },
    );

    return updated;
  }
}
