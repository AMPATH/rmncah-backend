import {
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

import { ChallengePriority } from '../enums/challenge-priority.enum.js';
import { ChallengeStatus } from '../enums/challenge-status.enum.js';

export class ReviewChallengeDto {
  @IsEnum(ChallengeStatus)
  status: ChallengeStatus;

  @IsOptional()
  @IsEnum(ChallengePriority)
  priority?: ChallengePriority;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reviewNotes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  resolutionSummary?: string;
}