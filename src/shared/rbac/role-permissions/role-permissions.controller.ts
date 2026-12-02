import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';
import { CurrentUser } from '../../../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../../../auth/interfaces/authenticated-user.interface.js';

import { SystemModule } from '../enum/system-module.enum.js';
import { RequirePermissions } from '../authorization/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../authorization/guards/permissions.guard.js';

import { AssignPermissionsDto } from './dto/assign-permissions.dto.js';
import { ReplacePermissionsDto } from './dto/replace-permissions.dto.js';
import { RolePermissionsService } from './role-permissions.service.js';

@Controller('roles/:roleId/permissions')
@ApiTags('RBAC - Role Permissions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class RolePermissionsController {
  constructor(
    private readonly rolePermissionsService: RolePermissionsService,
  ) {}

  // Retrieve permissions assigned to a role.
  @ApiOperation({ summary: 'Retrieve permissions assigned to a role' })
  @Get()
  @RequirePermissions(SystemModule.PLATFORM, 'platform.permissions.read')
  findRolePermissions(
    @Param('roleId', new ParseUUIDPipe({ version: '4' })) roleId: string,
  ) {
    return this.rolePermissionsService.findRolePermissions(roleId);
  }

  // Assign one or more permissions to a role.
  @ApiOperation({ summary: 'Assign permissions to a role' })
  @Post()
  @RequirePermissions(SystemModule.PLATFORM, 'platform.permissions.manage')
  assignPermissions(
    @Param('roleId', new ParseUUIDPipe({ version: '4' })) roleId: string,
    @Body() dto: AssignPermissionsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rolePermissionsService.assignPermissions(roleId, dto, user.id);
  }

  // Replace a role's whole permission set in one save.
  @ApiOperation({ summary: "Replace a role's permissions with the given set" })
  @Put()
  @RequirePermissions(SystemModule.PLATFORM, 'platform.permissions.manage')
  replacePermissions(
    @Param('roleId', new ParseUUIDPipe({ version: '4' })) roleId: string,
    @Body() dto: ReplacePermissionsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rolePermissionsService.replacePermissions(roleId, dto, user.id);
  }

  // Remove a permission from a role.
  @ApiOperation({ summary: 'Remove a permission from a role' })
  @Delete(':permissionId')
  @RequirePermissions(SystemModule.PLATFORM, 'platform.permissions.manage')
  removePermission(
    @Param('roleId', new ParseUUIDPipe({ version: '4' })) roleId: string,
    @Param('permissionId', new ParseUUIDPipe({ version: '4' }))
    permissionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rolePermissionsService.removePermission(
      roleId,
      permissionId,
      user.id,
    );
  }
}
