import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ApprovalsModule } from '../approvals/approvals.module.js';
import { RbacModule } from '../../shared/rbac/rbac.module.js';
import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { CasesModule } from '../cases/cases.module.js';
import { Case } from '../cases/entities/case.entity.js';
import { CaseRecommendation } from '../recommendations/entities/case-recommendation.entity.js';
import { CaseRecommendationAssignment } from '../recommendation-assignments/entities/case-recommendation-assignment.entity.js';
import { RecommendationEscalationsModule } from '../recommendation-escalations/recommendation-escalations.module.js';
import { FileStorageModule } from '../../shared/file-storage/file-storage.module.js';

import { RecommendationActivity } from './entities/recommendation-activity.entity.js';
import { RecommendationCompletionSubmission } from './entities/recommendation-completion-submission.entity.js';
import { RecommendationCompletionEvidence } from './entities/recommendation-completion-evidence.entity.js';
import { RecommendationActivitiesController } from './recommendation-activities.controller.js';
import { RecommendationActivitiesService } from './recommendation-activities.service.js';

@Module({
  imports: [
    RbacModule,
    ApprovalsModule,
    CasesModule,
    RecommendationEscalationsModule,
    FileStorageModule,
    TypeOrmModule.forFeature([
      Case,
      CaseRecommendation,
      CaseRecommendationAssignment,
      RecommendationActivity,
      RecommendationCompletionSubmission,
      RecommendationCompletionEvidence,
      UserRoleAssignment,
    ]),
  ],
  controllers: [RecommendationActivitiesController],
  providers: [RecommendationActivitiesService],
  exports: [RecommendationActivitiesService],
})
export class RecommendationActivitiesModule {}
