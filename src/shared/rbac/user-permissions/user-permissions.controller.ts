import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';

import { CurrentUser } from '../../../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';
import type { AuthenticatedUser } from '../../../auth/interfaces/authenticated-user.interface.js';

import { SystemModule } from '../enum/system-module.enum.js';
import { RequirePermissions } from '../authorization/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../authorization/guards/permissions.guard.js';

import { GrantUserPermissionDto } from './dto/grant-user-permission.dto.js';
import { UserPermissionsService } from './user-permissions.service.js';

@Controller('user-permissions')
@ApiTags('RBAC - User Permissions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class UserPermissionsController {
  constructor(
    private readonly userPermissionsService: UserPermissionsService,
  ) {}

  @ApiOperation({
    summary: 'Grant an additional permission directly to a user',
  })
  @Post()
  @RequirePermissions(
    SystemModule.PLATFORM,
    'platform.permissions.manage',
  )
  grantPermission(
    @Body() dto: GrantUserPermissionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.userPermissionsService.grantPermission(dto, user.id);
  }

  @ApiOperation({
    summary: 'List individual permission grants for a user',
  })
  @Get('user/:userId')
  @RequirePermissions(
    SystemModule.PLATFORM,
    'platform.permissions.read',
  )
  findUserPermissions(
    @Param('userId', new ParseUUIDPipe({ version: '4' }))
    userId: string,
  ) {
    return this.userPermissionsService.findUserPermissions(userId);
  }

  @ApiOperation({
    summary: 'Revoke an individual user permission grant',
  })
  @Patch(':id/revoke')
  @RequirePermissions(
    SystemModule.PLATFORM,
    'platform.permissions.manage',
  )
  revokePermission(
    @Param('id', new ParseUUIDPipe({ version: '4' }))
    id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.userPermissionsService.revokePermission(id, user.id);
  }
}
