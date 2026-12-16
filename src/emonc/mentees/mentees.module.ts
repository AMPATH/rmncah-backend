
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { MenteesController } from './mentees.controller.js';
import { MenteesService } from './mentees.service.js';

import { User } from '../../shared/users/entities/user.entity.js';
import { Role } from '../../shared/rbac/roles/entities/role.entity.js';
import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { UserOrganizationAssignment } from '../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';
import { Facility } from '../../facilities/entities/facility.entity.js';

import { CohortMentee } from '../cohorts/entities/cohort-mentee.entity.js';
import { CohortModuleAssignment } from '../cohorts/cohort-module-assignments/entities/cohort-module-assignment.entity.js';
import { TrainingSession } from '../cohorts/cohort-module-assignments/training-sessions/entities/training-sessions.entity.js';

import { Progress } from '../progress/entities/progress.entity.js';
import { SectionProgress } from '../progress/entities/section-progress.entity.js';

import { UsersModule } from '../../shared/users/users.module.js';
import { InvitationsModule } from '../../shared/invitations/invitations.module.js';
import { ProgressModule } from '../progress/progress.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      Role,
      UserRoleAssignment,
      UserOrganizationAssignment,
      Facility,
      CohortMentee,
      CohortModuleAssignment,
      TrainingSession,
      Progress,
      SectionProgress,
    ]),
    UsersModule,
    InvitationsModule,
    ProgressModule,
  ],
  controllers: [MenteesController],
  providers: [MenteesService],
  exports: [MenteesService],
})
export class MenteesModule {}
