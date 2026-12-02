import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';

import { SystemModule } from '../enum/system-module.enum.js';
import { RequirePermissions } from '../authorization/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../authorization/guards/permissions.guard.js';

import { RbacAuditService } from './rbac-audit.service.js';

type AuditEntityType = 'ROLE' | 'USER_ROLE_ASSIGNMENT';

@Controller('rbac-audit')
@ApiTags('RBAC - Audit')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class RbacAuditController {
  constructor(
    private readonly rbacAuditService: RbacAuditService,
  ) {}

  @Get('recent')
  @ApiOperation({ summary: 'Retrieve recent RBAC audit history' })
  @RequirePermissions(SystemModule.PLATFORM, 'platform.audit_logs.read')
  findRecent(@Query('limit') limit?: string) {
    let parsedLimit = 50;

    if (limit !== undefined) {
      parsedLimit = Number(limit);

      if (!Number.isInteger(parsedLimit) || parsedLimit < 1) {
        throw new BadRequestException(
          'The limit must be a positive integer.',
        );
      }
    }

    return this.rbacAuditService.findRecent(parsedLimit);
  }

  @Get('entity/:entityType/:entityId')
  @ApiOperation({ summary: 'Retrieve audit history for an RBAC entity' })
  @RequirePermissions(SystemModule.PLATFORM, 'platform.audit_logs.read')
  findForEntity(
    @Param('entityType') entityType: string,
    @Param('entityId', new ParseUUIDPipe({ version: '4' }))
    entityId: string,
  ) {
    if (
      entityType !== 'ROLE' &&
      entityType !== 'USER_ROLE_ASSIGNMENT'
    ) {
      throw new BadRequestException(
        'Entity type must be ROLE or USER_ROLE_ASSIGNMENT.',
      );
    }

    return this.rbacAuditService.findForEntity(
      entityType as AuditEntityType,
      entityId,
    );
  }
}
