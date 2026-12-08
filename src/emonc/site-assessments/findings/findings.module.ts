
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { FindingsController } from './findings.controller.js';
import { FindingsService } from './findings.service.js';
import { FacilityAssessmentsModule } from '../facility-assessments/facility-assessments.module.js';

import { Finding } from './entities/finding.entity.js';
import { FacilityAssessment } from '../facility-assessments/entities/facility-assessment.entity/facility-assessment.entity.js';
import { AssessmentSection } from '../templates/entities/assessment-section.entity.js';
import { AssessmentQuestion } from '../templates/entities/assessment-question.entity.js';
import { AssessmentResponse } from '../responses/entities/assessment-response.entity.js';
import { Recommendation } from '../recommendations/entities/recommendation.entity.js';

@Module({
  imports: [
    FacilityAssessmentsModule,
    TypeOrmModule.forFeature([
      Finding,
      FacilityAssessment,
      AssessmentSection,
      AssessmentResponse,
      AssessmentQuestion,
      Recommendation,
    ]),
  ],
  controllers: [FindingsController],
  providers: [FindingsService],
  exports: [FindingsService],
})
export class FindingsModule {}
