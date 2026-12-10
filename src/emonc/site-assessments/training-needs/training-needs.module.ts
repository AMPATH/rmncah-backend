import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { FacilityTrainingNeedsAssessment } from './entities/facility-training-needs-assessment.entity.js';

import { TrainingNeedsController } from './training-needs.controller.js';
import { TrainingNeedsService } from './training-needs.service.js';

import { FacilityAssessmentsModule } from '../facility-assessments/facility-assessments.module.js';
import { RecommendationsModule } from '../recommendations/recommendations.module.js';
import { TrainingModulesModule } from '../../modules/training-modules/training-modules.module.js';
import { FacilityTrainingNeedItem } from './entities/facility-training-needs-item.entity.js';
import { FacilityTrainingNeedModule } from './entities/facility-training-needs-modules.entity.js';
import { AuthorizationModule } from '../../../shared/rbac/authorization/authorization.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      FacilityTrainingNeedsAssessment,
      FacilityTrainingNeedItem,
      FacilityTrainingNeedModule,
    ]),
    FacilityAssessmentsModule,
    RecommendationsModule,
    TrainingModulesModule,
     AuthorizationModule,
  ],
  controllers: [TrainingNeedsController],
  providers: [TrainingNeedsService],
  exports: [TrainingNeedsService],
})
export class TrainingNeedsModule {}