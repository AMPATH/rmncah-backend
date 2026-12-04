
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { FeedbackController } from './feedback.controller.js';
import { FeedbackService } from './feedback.service.js';

import { Feedback } from './entities/feedback.entity.js';
import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { ChallengesModule } from './challenges/challenges.module.js';



@Module({
  imports: [
    TypeOrmModule.forFeature([
      Feedback,
      UserRoleAssignment,
    ]),
    ChallengesModule,
  ],
  controllers: [FeedbackController],
  providers: [FeedbackService],
  exports: [FeedbackService],
})
export class FeedbackModule {}
