
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ScoringService } from './scoring.service.js';

import { AssessmentResponse } from '../responses/entities/assessment-response.entity.js';
import { FacilityAssessment } from '../facility-assessments/entities/facility-assessment.entity/facility-assessment.entity.js';
import { AssessmentSection } from '../templates/entities/assessment-section.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AssessmentResponse,
      FacilityAssessment,
      AssessmentSection,
    ]),
  ],
  providers: [ScoringService],
  exports: [ScoringService],
})
export class ScoringModule {}
