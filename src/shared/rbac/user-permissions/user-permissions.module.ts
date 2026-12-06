import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';

import { User } from '../../users/entities/user.entity.js';
import { UserOrganizationAssignment } from '../../user-organization-assignments/entities/user-organization-assignment.entity.js';

import { Permission } from '../permissions/entities/permission.entity.js';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { RbacAuditModule } from '../audit/rbac-audit.module.js';

import { UserPermissionAssignment } from './entities/user-permission-assignment.entity.js';
import { UserPermissionsController } from './user-permissions.controller.js';
import { UserPermissionsService } from './user-permissions.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      UserPermissionAssignment,
      User,
      Permission,
      UserOrganizationAssignment,
    ]),
    AuthorizationModule,
    RbacAuditModule,
  ],
  controllers: [UserPermissionsController],
  providers: [UserPermissionsService, JwtAuthGuard],
  exports: [UserPermissionsService],
})
export class UserPermissionsModule {}
