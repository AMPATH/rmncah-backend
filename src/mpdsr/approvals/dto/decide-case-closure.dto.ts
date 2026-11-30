import {
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

import { CaseApprovalDecision } from '../enums/case-approval.enum.js';

export class DecideCaseClosureDto {
  @IsEnum(CaseApprovalDecision)
  decision: CaseApprovalDecision;

  // Optional remarks accompanying the Chair's approval.
  @IsOptional()
  @IsString()
  @MinLength(3)
  @Matches(/\S/, { message: 'Remarks must contain non-whitespace characters.' })
  @MaxLength(3000)
  remarks?: string;
}
