import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { User } from './entities/user.entity.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

import { UserRoleAssignment } from '../rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { UserOrganizationAssignmentsModule } from '../user-organization-assignments/user-organization-assignments.module.js';
import { UserRoleAssignmentsModule } from '../rbac/user-role-assignments/user-role-assignments.module.js';

import { InvitationsModule } from '../invitations/invitations.module.js';
import { SessionsModule } from '../../auth/sessions/sessions.module.js';
import { AuthorizationModule } from '../rbac/authorization/authorization.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, UserRoleAssignment]),
    InvitationsModule,
    SessionsModule,
    AuthorizationModule,
    UserOrganizationAssignmentsModule,
    UserRoleAssignmentsModule,
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}