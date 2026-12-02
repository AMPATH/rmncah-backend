import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

import { RecommendationAssignmentLevel } from '../enums/recommendation-assignment.enum.js';

export class ReassignRecommendationAssignmentDto {
  @IsEnum(RecommendationAssignmentLevel)
  targetLevel: RecommendationAssignmentLevel;

  @IsOptional()
  @IsUUID()
  countyId?: string;

  @IsOptional()
  @IsUUID()
  subCountyId?: string;

  @IsOptional()
  @IsUUID()
  facilityId?: string;

  @IsOptional()
  @IsUUID()
  communityUnitId?: string;

  @IsUUID()
  responsibleUserId: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  instructions?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  reason: string;

  // Required when the work is overdue: the new completion date.
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'dueDate must use YYYY-MM-DD format.',
  })
  dueDate?: string;
}
