
import { Module } from '@nestjs/common';
import { FileStorageModule } from '../../../shared/file-storage/file-storage.module.js';
import { TypeOrmModule } from '@nestjs/typeorm';

import { LearningMaterial } from './entities/learning-material.entity.js';
import { TrainingModule } from '../training-modules/entities/training-module.entity.js';

import { CohortMentee } from '../../cohorts/entities/cohort-mentee.entity.js';

import { CohortModuleAssignment } from '../../cohorts/cohort-module-assignments/entities/cohort-module-assignment.entity.js';

import { UserRoleAssignment } from '../../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';

import { LearningMaterialsController } from './learning-materials.controller.js';
import { LearningMaterialsService } from './learning-materials.service.js';

import { RolesGuard } from '../../../shared/rbac/roles/guards/roles.guard.js';

@Module({
  imports: [
    FileStorageModule,
    TypeOrmModule.forFeature([
      LearningMaterial,
      TrainingModule,
      UserRoleAssignment,
      CohortMentee,
      CohortModuleAssignment,
    ]),
  ],
  controllers: [LearningMaterialsController],
  providers: [
    LearningMaterialsService,
    RolesGuard,
  ],
  exports: [
    LearningMaterialsService,
  ],
})
export class LearningMaterialsModule {}
