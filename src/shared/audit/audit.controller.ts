import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { RequirePermissions } from '../rbac/authorization/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../rbac/authorization/guards/permissions.guard.js';
import { SystemModule } from '../rbac/enum/system-module.enum.js';

import { AUDIT_READ_PERMISSION } from './audit.constants.js';
import { AuditService } from './audit.service.js';
import { parseAuditQuery } from './dto/audit-query.dto.js';
import { PaginatedAuditLogsResponseDto } from './dto/audit-response.dto.js';

const ENTITY_TYPE_PATTERN = /^[A-Z][A-Z0-9_]{0,49}$/;

/**
 * Served on /audit. The legacy /rbac-audit prefix is kept so existing
 * clients keep working (recent and entity/:type/:id behave as before).
 */
@Controller(['audit', 'rbac-audit'])
@ApiTags('Audit')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @ApiOperation({
    summary:
      'Search audit history (filters: module, action, status, actorUserId, entityType, entityId, organizationId, from, to, page, limit)',
  })
  @ApiOkResponse({ type: PaginatedAuditLogsResponseDto })
  @RequirePermissions(SystemModule.PLATFORM, AUDIT_READ_PERMISSION)
  search(@Query() query: Record<string, string | string[] | undefined>) {
    return this.auditService.query(parseAuditQuery(query));
  }

  @Get('recent')
  @ApiOperation({ summary: 'Retrieve recent audit history' })
  @RequirePermissions(SystemModule.PLATFORM, AUDIT_READ_PERMISSION)
  findRecent(@Query('limit') limit?: string) {
    let parsedLimit = 50;

    if (limit !== undefined) {
      parsedLimit = Number(limit);

      if (!Number.isInteger(parsedLimit) || parsedLimit < 1) {
        throw new BadRequestException('The limit must be a positive integer.');
      }
    }

    return this.auditService.findRecent(parsedLimit);
  }

  @Get('entity/:entityType/:entityId')
  @ApiOperation({ summary: 'Retrieve audit history for one record' })
  @RequirePermissions(SystemModule.PLATFORM, AUDIT_READ_PERMISSION)
  findForEntity(
    @Param('entityType') entityType: string,
    @Param('entityId', new ParseUUIDPipe({ version: '4' }))
    entityId: string,
  ) {
    if (!ENTITY_TYPE_PATTERN.test(entityType)) {
      throw new BadRequestException(
        'Entity type must be UPPER_SNAKE_CASE, up to 50 characters.',
      );
    }

    return this.auditService.findForEntity(entityType, entityId);
  }
}
