import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

import { ChallengeCategory } from '../enums/challenge-category.enum.js';
import { ChallengePriority } from '../enums/challenge-priority.enum.js';

export class CreateChallengeDto {
  @IsUUID()
  facilityId: string;

  @IsOptional()
  @IsUUID()
  cohortId?: string;

  @IsOptional()
  @IsUUID()
  trainingModuleId?: string;

  @IsOptional()
  @IsUUID()
  feedbackId?: string;

  @IsEnum(ChallengeCategory)
  category: ChallengeCategory;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsString()
  @IsNotEmpty()
  description: string;

  @IsOptional()
  @IsEnum(ChallengePriority)
  priority?: ChallengePriority;
}