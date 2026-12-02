import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';

import { AuthorizationModule } from '../authorization/authorization.module.js';
import { RbacAuditModule } from '../audit/rbac-audit.module.js';
import { Permission } from '../permissions/entities/permission.entity.js';
import { RolePermission } from '../role-permissions/entities/role-permission.entity.js';
import { UserRoleAssignment } from '../user-role-assignments/entities/user-role-assignment.entity.js';

import { Role } from './entities/role.entity.js';
import { RolesController } from './roles.controller.js';
import { RolesService } from './roles.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Role,
      Permission,
      RolePermission,
      UserRoleAssignment,
    ]),
    AuthorizationModule,
    RbacAuditModule,
  ],
  controllers: [RolesController],
  providers: [RolesService, JwtAuthGuard],
  exports: [RolesService],
})
export class RolesModule {}
