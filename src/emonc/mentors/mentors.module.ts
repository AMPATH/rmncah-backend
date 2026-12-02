
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { User } from '../../shared/users/entities/user.entity.js';
import { UsersModule } from '../../shared/users/users.module.js';
import { InvitationsModule } from '../../shared/invitations/invitations.module.js';
import { UserOrganizationAssignmentsModule } from '../../shared/user-organization-assignments/user-organization-assignments.module.js';
import { UserRoleAssignmentsModule } from '../../shared/rbac/user-role-assignments/user-role-assignments.module.js';

import { MentorsController } from './mentors.controller.js';
import { MentorsService } from './mentors.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([User]),
    UsersModule,
    InvitationsModule,
    UserOrganizationAssignmentsModule,
    UserRoleAssignmentsModule,
  ],
  controllers: [MentorsController],
  providers: [MentorsService],
})
export class MentorsModule {}
