
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Facility } from '../../../facilities/entities/facility.entity.js';
import { AssessmentTemplate } from '../templates/entities/assessment-template.entity.js';

import { FacilityAssessmentsController } from './facility-assessments.controller.js';
import { FacilityAssessmentsService } from './facility-assessments.service.js';
import { FacilityAssessment } from './entities/facility-assessment.entity/facility-assessment.entity.js';

import { ScoringModule } from '../scoring/scoring.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      FacilityAssessment,
      Facility,
      AssessmentTemplate,
    ]),
    ScoringModule,
  ],
  controllers: [FacilityAssessmentsController],
  providers: [FacilityAssessmentsService],
  exports: [FacilityAssessmentsService],
})
export class FacilityAssessmentsModule {}
