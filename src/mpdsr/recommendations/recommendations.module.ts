import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { RbacModule } from '../../shared/rbac/rbac.module.js';

import { CasesModule } from '../cases/cases.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { CaseContributingFactor } from '../cases/entities/case-contributing-factor.entity.js';

import { CaseRecommendation } from './entities/case-recommendation.entity.js';
import { CaseRecommendationAssignment } from '../recommendation-assignments/entities/case-recommendation-assignment.entity.js';
import { RecommendationCompletionSubmission } from '../recommendation-activities/entities/recommendation-completion-submission.entity.js';
import { RecommendationEscalation } from '../recommendation-escalations/entities/recommendation-escalation.entity.js';
import { UserOrganizationAssignment } from '../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';
import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { RecommendationsController } from './recommendations.controller.js';
import { RecommendationsService } from './recommendations.service.js';
import { RecommendationsListService } from './recommendations-list.service.js';

@Module({
  imports: [
    RbacModule,
    CasesModule,
    ReportsModule,
    TypeOrmModule.forFeature([
      CaseRecommendation,
      CaseContributingFactor,
      CaseRecommendationAssignment,
      RecommendationCompletionSubmission,
      RecommendationEscalation,
      UserOrganizationAssignment,
      UserRoleAssignment,
    ]),
  ],
  controllers: [RecommendationsController],
  providers: [RecommendationsService, RecommendationsListService],
  exports: [RecommendationsService, RecommendationsListService],
})
export class RecommendationsModule {}
