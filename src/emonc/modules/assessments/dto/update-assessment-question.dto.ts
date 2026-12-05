import { PartialType } from '@nestjs/mapped-types';
import { CreateAssessmentQuestionDto } from './create-assessment-question.dto.js';

export class UpdateAssessmentQuestionDto extends PartialType(
  CreateAssessmentQuestionDto,
) {}