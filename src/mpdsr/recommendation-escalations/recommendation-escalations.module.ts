import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CasesModule } from '../cases/cases.module.js';
import { EmailModule } from '../../shared/email/email.module.js';
import { RbacModule } from '../../shared/rbac/rbac.module.js';

import { Case } from '../cases/entities/case.entity.js';
import { CaseRecommendation } from '../recommendations/entities/case-recommendation.entity.js';
import { CaseRecommendationAssignment } from '../recommendation-assignments/entities/case-recommendation-assignment.entity.js';
import { RecommendationCompletionSubmission } from '../recommendation-activities/entities/recommendation-completion-submission.entity.js';

import { User } from '../../shared/users/entities/user.entity.js';
import { UserOrganizationAssignment } from '../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';
import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { Role } from '../../shared/rbac/roles/entities/role.entity.js';

import { RecommendationEscalation } from './entities/recommendation-escalation.entity.js';
import { RecommendationEscalationNotification } from './entities/recommendation-escalation-notification.entity.js';

import { RecommendationEscalationsController } from './recommendation-escalations.controller.js';
import { RecommendationEscalationsService } from './recommendation-escalations.service.js';
import { RecommendationEscalationSchedulerService } from './recommendation-escalation-scheduler.service.js';
import { NotificationsModule } from '../notifications/notifications.module.js';

@Module({
  imports: [
    CasesModule,
    EmailModule,
    RbacModule,
    NotificationsModule,
    TypeOrmModule.forFeature([
      Case,
      CaseRecommendation,
      CaseRecommendationAssignment,
      RecommendationCompletionSubmission,
      RecommendationEscalation,
      RecommendationEscalationNotification,
      User,
      UserOrganizationAssignment,
      UserRoleAssignment,
      Role,
    ]),
  ],
  controllers: [RecommendationEscalationsController],
  providers: [
    RecommendationEscalationsService,
    RecommendationEscalationSchedulerService,
  ],
  exports: [RecommendationEscalationsService],
})
export class RecommendationEscalationsModule {}
