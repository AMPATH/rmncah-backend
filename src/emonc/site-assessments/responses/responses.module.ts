
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ResponsesController } from './responses.controller.js';
import { ResponsesService } from './responses.service.js';

import { AssessmentSection } from '../templates/entities/assessment-section.entity.js';
import { AssessmentQuestion } from '../templates/entities/assessment-question.entity.js';
import { AssessmentResponse } from './entities/assessment-response.entity.js';
import { FacilityAssessment } from '../facility-assessments/entities/facility-assessment.entity/facility-assessment.entity.js';

import { ScoringModule } from '../scoring/scoring.module.js';
import { FindingsModule } from '../findings/findings.module.js';
import { FacilityAssessmentsModule } from '../facility-assessments/facility-assessments.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AssessmentResponse,
      FacilityAssessment,
      AssessmentSection,
      AssessmentQuestion,
    ]),
    ScoringModule,
    FindingsModule,
    FacilityAssessmentsModule,
  ],
  controllers: [ResponsesController],
  providers: [ResponsesService],
  exports: [ResponsesService],
})
export class ResponsesModule {}
