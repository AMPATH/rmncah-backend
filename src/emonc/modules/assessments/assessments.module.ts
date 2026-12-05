
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AssessmentsController } from './assessments.controller.js';
import { AssessmentsService } from './assessments.service.js';

import { ModuleAssessment } from './entities/module-assessment.entity.js';
import { AssessmentQuestion } from './entities/assessment-question.entity.js';
import { AssessmentAttempt } from './entities/assessment-attempt.entity.js';
import { AssessmentAttemptAnswer } from './entities/assessment-attempt-answer.entity.js';

import { Progress } from '../../progress/entities/progress.entity.js';
import { ProgressModule } from '../../progress/progress.module.js';

import { ModuleSection } from '../module-sections/entities/module-section.entity.js';
import { RolesModule } from '../../../shared/rbac/roles/roles.module.js';
import { UserRoleAssignment } from '../../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ModuleAssessment,
      AssessmentQuestion,
      AssessmentAttempt,
      AssessmentAttemptAnswer,
      Progress,
      ModuleSection,
     UserRoleAssignment,
    ]),
    ProgressModule,
    RolesModule,
  ],
  controllers: [AssessmentsController],
  providers: [AssessmentsService],
  exports: [AssessmentsService],
})
export class AssessmentsModule {}
