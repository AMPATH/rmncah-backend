import { NotificationsModule } from '../notifications/notifications.module.js';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { RbacModule } from '../../shared/rbac/rbac.module.js';
import { CasesModule } from '../cases/cases.module.js';

import { Case } from '../cases/entities/case.entity.js';
import { CaseRecommendation } from '../recommendations/entities/case-recommendation.entity.js';
import { CaseRecommendationAssignment } from '../recommendation-assignments/entities/case-recommendation-assignment.entity.js';
import { RecommendationCompletionSubmission } from '../recommendation-activities/entities/recommendation-completion-submission.entity.js';

import { ApprovalsController } from './approvals.controller.js';
import { ApprovalsService } from './approvals.service.js';
import { CaseApproval } from './entities/case-approval.entity.js';

@Module({
  imports: [
    RbacModule,
    CasesModule,
    NotificationsModule,
    TypeOrmModule.forFeature([
      CaseApproval,
      Case,
      CaseRecommendation,
      CaseRecommendationAssignment,
      RecommendationCompletionSubmission,
    ]),
  ],
  controllers: [ApprovalsController],
  providers: [ApprovalsService],
  exports: [ApprovalsService],
})
export class ApprovalsModule {}
