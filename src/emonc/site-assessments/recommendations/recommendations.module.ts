
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { RecommendationsController } from './recommendations.controller.js';
import { RecommendationsService } from './recommendations.service.js';
import { FacilityAssessmentsModule } from '../facility-assessments/facility-assessments.module.js';
import { Finding } from '../findings/entities/finding.entity.js';
import { Recommendation } from './entities/recommendation.entity.js';

@Module({
  imports: [
    FacilityAssessmentsModule,
    TypeOrmModule.forFeature([
      Recommendation,
      Finding,
    ]),
  ],
  controllers: [RecommendationsController],
  providers: [RecommendationsService],
  exports: [RecommendationsService],
})
export class RecommendationsModule {}
