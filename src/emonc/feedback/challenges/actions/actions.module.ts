
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ActionsController } from './actions.controller.js';
import { ActionsService } from './actions.service.js';

import { ChallengeAction } from './entities/challenge-action.entity.js';
import { Challenge } from '../entities/challenge.entity.js';
import { UserRoleAssignment } from '../../../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { UserOrganizationAssignment } from '../../../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ChallengeAction,
      Challenge,
      UserRoleAssignment,
      UserOrganizationAssignment,
    ]),
  ],
  controllers: [ActionsController],
  providers: [ActionsService],
  exports: [ActionsService],
})
export class ActionsModule {}
