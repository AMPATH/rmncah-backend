
import {
  IsArray,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

import { AssessmentResponseDto } from './assessment-response.dto.js';

export class SaveSectionResponsesDto {
  @IsUUID()
  sectionId: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AssessmentResponseDto)
  responses: AssessmentResponseDto[];
}
