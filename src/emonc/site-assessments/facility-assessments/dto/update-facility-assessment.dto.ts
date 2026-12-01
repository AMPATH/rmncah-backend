
import { PartialType } from '@nestjs/swagger';
import { CreateFacilityAssessmentDto } from './create-facility-assessment.dto.js';




export class UpdateFacilityAssessmentDto extends PartialType(CreateFacilityAssessmentDto) {}
