import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { TrainingModule } from './entities/training-module.entity.js';

import { TrainingModulesService } from './training-modules.service.js';
import { TrainingModulesController } from './training-modules.controller.js';
import { UserRoleAssignment } from '../../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { RolesGuard } from '../../../shared/rbac/roles/guards/roles.guard.js';
import { ModuleSection } from '../module-sections/entities/module-section.entity.js';
import { LearningMaterial } from '../learning-materials/entities/learning-material.entity.js';
import { FileStorageModule } from '../../../shared/file-storage/file-storage.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      TrainingModule,
      ModuleSection,
      UserRoleAssignment,
      LearningMaterial,
    ]),
    FileStorageModule,
  ],
  controllers: [TrainingModulesController],
  providers: [
    TrainingModulesService,
    RolesGuard,
  ],
  exports: [TrainingModulesService],
})
export class TrainingModulesModule {}
