import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { TemplatesController } from './templates.controller.js';
import { TemplatesService } from './templates.service.js';

import { AssessmentTemplate } from './entities/assessment-template.entity.js';
import { AssessmentSection } from './entities/assessment-section.entity.js';
import { AssessmentQuestion } from './entities/assessment-question.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AssessmentTemplate,
      AssessmentSection,
      AssessmentQuestion,
    ]),
  ],
  controllers: [TemplatesController],
  providers: [TemplatesService],
  exports: [TemplatesService],
})
export class TemplatesModule {}