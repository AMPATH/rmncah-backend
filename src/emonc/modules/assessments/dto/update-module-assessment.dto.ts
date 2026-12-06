import { PartialType } from '@nestjs/mapped-types';
import { CreateModuleAssessmentDto } from './create-module-assessment.dto.js';

export class UpdateModuleAssessmentDto extends PartialType(
  CreateModuleAssessmentDto,
) {}