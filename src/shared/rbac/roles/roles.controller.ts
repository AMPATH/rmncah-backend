import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseEnumPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';
import { CurrentUser } from '../../../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../../../auth/interfaces/authenticated-user.interface.js';

import { SystemModule } from '../enum/system-module.enum.js';
import { RequirePermissions } from '../authorization/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../authorization/guards/permissions.guard.js';

import { CreateRoleDto } from './dto/create-role.dto.js';
import { UpdateRoleDto } from './dto/update-role.dto.js';
import { RolesService } from './roles.service.js';

@Controller('roles')
@ApiTags('RBAC - Roles')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @ApiOperation({ summary: 'Retrieve roles, optionally filtered by module' })
  @Get()
  @RequirePermissions(SystemModule.PLATFORM, 'platform.roles.read')
  findAll(
    @Query('module', new ParseEnumPipe(SystemModule, { optional: true }))
    module?: SystemModule,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.rolesService.findAll(module, includeInactive === 'true');
  }

  @ApiOperation({ summary: 'Retrieve a role by its code' })
  @Get(':code')
  @RequirePermissions(SystemModule.PLATFORM, 'platform.roles.read')
  async findByCode(@Param('code') code: string) {
    const role = await this.rolesService.findByCode(code);

    if (!role) {
      throw new NotFoundException(`Role with code "${code}" not found`);
    }

    return role;
  }

  @ApiOperation({ summary: 'Create a role with selected permissions' })
  @Post()
  @RequirePermissions(
    SystemModule.PLATFORM,
    'platform.roles.create',
    'platform.permissions.manage',
  )
  create(
    @Body() dto: CreateRoleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rolesService.create(dto, user.id);
  }

  @ApiOperation({ summary: 'Update role details and permissions' })
  @Patch(':code')
  @RequirePermissions(
    SystemModule.PLATFORM,
    'platform.roles.update',
    'platform.permissions.manage',
  )
  update(
    @Param('code') code: string,
    @Body() dto: UpdateRoleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rolesService.update(code, dto, user.id);
  }

  @ApiOperation({ summary: 'Deactivate a role without deleting its history' })
  @Patch(':code/deactivate')
  @RequirePermissions(SystemModule.PLATFORM, 'platform.roles.update')
  deactivate(
    @Param('code') code: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rolesService.deactivate(code, user.id);
  }

  @ApiOperation({ summary: 'Reactivate a previously deactivated role' })
  @Patch(':code/activate')
  @RequirePermissions(SystemModule.PLATFORM, 'platform.roles.update')
  activate(
    @Param('code') code: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rolesService.activate(code, user.id);
  }
}
