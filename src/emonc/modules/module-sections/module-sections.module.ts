
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ModuleSectionsService } from './module-sections.service.js';
import { ModuleSectionsController } from './module-sections.controller.js';
import { ModuleSectionDownloadsController } from './module-section-downloads.controller.js';

import { ModuleSection } from './entities/module-section.entity.js';
import { TrainingModule } from '../training-modules/entities/training-module.entity.js';

import { RolesGuard } from '../../../shared/rbac/roles/guards/roles.guard.js';
import { FileStorageModule } from '../../../shared/file-storage/file-storage.module.js';
import { UserRoleAssignment } from '../../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { CohortModuleAssignment } from '../../cohorts/cohort-module-assignments/entities/cohort-module-assignment.entity.js';
import { ProgressModule } from '../../progress/progress.module.js';

@Module({
  imports: [
    FileStorageModule,
    ProgressModule,
    TypeOrmModule.forFeature([
      ModuleSection,
      TrainingModule,
      UserRoleAssignment,
      CohortModuleAssignment,
    ]),
  ],
  controllers: [
    ModuleSectionsController,
    ModuleSectionDownloadsController,
  ],
  providers: [
    ModuleSectionsService,
    RolesGuard,
  ],
})
export class ModuleSectionsModule {}
