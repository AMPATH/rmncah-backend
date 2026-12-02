import { Module } from '@nestjs/common';
import { TemplatesModule } from './templates/templates.module.js';
import { FacilityAssessmentsModule } from './facility-assessments/facility-assessments.module.js';
import { ResponsesController } from './responses/responses.controller.js';
import { ResponsesModule } from './responses/responses.module.js';
import { ScoringModule } from './scoring/scoring.module.js';
import { FindingsModule } from './findings/findings.module.js';
import { RecommendationsModule } from './recommendations/recommendations.module.js';

@Module({
  imports: [TemplatesModule, FacilityAssessmentsModule, ResponsesModule, ScoringModule, FindingsModule, RecommendationsModule],
  controllers: [ResponsesController]
})
export class SiteAssessmentsModule {}
