import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Cohorts
import { Cohort } from '../cohorts/entities/cohort.entity.js';
import { CohortMentee } from '../cohorts/entities/cohort-mentee.entity.js';
import { CohortModuleAssignment } from '../cohorts/cohort-module-assignments/entities/cohort-module-assignment.entity.js';

// Learning progress
import { Progress } from '../progress/entities/progress.entity.js';
import { SectionProgress } from '../progress/entities/section-progress.entity.js';
import { LearningMaterialProgress } from '../progress/entities/learning-material-progress.entity.js';

// Learning modules
import { TrainingModule } from '../modules/training-modules/entities/training-module.entity.js';
import { ModuleSection } from '../modules/module-sections/entities/module-section.entity.js';
import { LearningMaterial } from '../modules/learning-materials/entities/learning-material.entity.js';

// Assessments
import { ModuleAssessment } from '../modules/assessments/entities/module-assessment.entity.js';
import { AssessmentAttempt } from '../modules/assessments/entities/assessment-attempt.entity.js';

// Organisation
import { Facility } from '../../facilities/entities/facility.entity.js';
import { County } from '../../locations/counties/entities/county.entity.js';
import { SubCounty } from '../../locations/sub-counties/entities/sub-county.entity.js';
import { User } from '../../shared/users/entities/user.entity.js';
import { UserOrganizationAssignment } from '../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';

// Feedback and challenges
import { Feedback } from '../feedback/entities/feedback.entity.js';
import { Challenge } from '../feedback/challenges/entities/challenge.entity.js';
import { ChallengeAction } from '../feedback/challenges/actions/entities/challenge-action.entity.js';

// Report controllers
import { MenteeReportController } from './mentee/mentee-report/mentee-report.controller.js';
import { MentorReportController } from './mentor/mentor-report/mentor-report.controller.js';
import { CountyReportController } from './county/county-report/county-report.controller.js';
import { ProgramLeadReportController } from './program-lead/program-lead-report/program-lead-report.controller.js';

// Report services
import { MenteeReportService } from './mentee/mentee-report/mentee-report.service.js';
import { MentorReportService } from './mentor/mentor-report/mentor-report.service.js';
import { CountyReportService } from './county/county-report/county-report.service.js';
import { ProgramLeadReportService } from './program-lead/program-lead-report/program-lead-report.service.js';
import { FeedbackChallengesReportService } from './feedback-challenges/feedback-challenges-report/feedback-challenges-report.service.js';
import { ReportsService } from './reports/reports.service.js';

// Export services
import { PdfExportService } from './exports/pdf-export/pdf-export.service.js';
import { ExcelExportService } from './exports/excel-export/excel-export.service.js';
import { AuthorizationModule } from '../../shared/rbac/authorization/authorization.module.js';
import { Role } from '../../shared/rbac/roles/entities/role.entity.js';
import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { FeedbackChallengesReportController } from './feedback-challenges/feedback-challenges-report/feedback-challenges-report.controller.js';

@Module({
  imports: [
      AuthorizationModule,
    TypeOrmModule.forFeature([
      Cohort,
      CohortMentee,
      CohortModuleAssignment,
      Progress,
      SectionProgress,
      LearningMaterialProgress,
      TrainingModule,
      ModuleSection,
      LearningMaterial,
      ModuleAssessment,
      AssessmentAttempt,
      Facility,
      County,
      SubCounty,
      User,
      UserOrganizationAssignment,
      Feedback,
      Challenge,
      ChallengeAction,
      Role,
      UserRoleAssignment,
    ]),
  ],
  controllers: [
    MenteeReportController,
    MentorReportController,
    CountyReportController,
    ProgramLeadReportController,
    FeedbackChallengesReportController,
  ],
  providers: [
    MenteeReportService,
    MentorReportService,
    CountyReportService,
    ProgramLeadReportService,
    FeedbackChallengesReportService,
    ReportsService,
    PdfExportService,
    ExcelExportService,
  ],
})
export class ReportsModule {}
