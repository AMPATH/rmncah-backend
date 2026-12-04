
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ChallengesController } from './challenges.controller.js';
import { ChallengesService } from './challenges.service.js';
import { Challenge } from './entities/challenge.entity.js';
import { UserRoleAssignment } from '../../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { ActionsModule } from './actions/actions.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Challenge,
      UserRoleAssignment,
    ]),
    ActionsModule,
  ],
  controllers: [ChallengesController],
  providers: [ChallengesService],
  exports: [ChallengesService],
})
export class ChallengesModule {}
