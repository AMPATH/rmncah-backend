import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CohortsService } from './cohorts.service.js';
import { CohortsController } from './cohorts.controller.js';
import { CohortModuleAssignmentsModule } from './cohort-module-assignments/cohort-module-assignments.module.js';

import { Cohort } from './entities/cohort.entity.js';
import { CohortMentee } from './entities/cohort-mentee.entity.js';
import { CohortTransferRequest } from './entities/cohort-transfer-request.entity.js';

import { Facility } from '../../facilities/entities/facility.entity.js';
import { User } from '../../shared/users/entities/user.entity.js';
import { AuthorizationModule } from '../../shared/rbac/authorization/authorization.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ProgressModule } from '../progress/progress.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Cohort,
      CohortMentee,
      CohortTransferRequest,
      Facility,
      User,
    ]),
    CohortModuleAssignmentsModule,
    AuthorizationModule,
    NotificationsModule,
    ProgressModule,
  ],
  controllers: [CohortsController],
  providers: [CohortsService],
  exports: [CohortsService],
})
export class CohortsModule {}