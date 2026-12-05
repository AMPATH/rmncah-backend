import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

import { RecommendationAssignmentStatus } from '../../recommendation-assignments/enums/recommendation-assignment.enum.js';

export enum RecommendationCompletionFilter {
  NOT_SUBMITTED = 'NOT_SUBMITTED',
  PENDING_VERIFICATION = 'PENDING_VERIFICATION',
  RETURNED = 'RETURNED',
  VERIFIED = 'VERIFIED',
}

export enum RecommendationSortBy {
  DUE_DATE = 'DUE_DATE',
  CREATED_AT = 'CREATED_AT',
}

export enum SortOrder {
  ASC = 'ASC',
  DESC = 'DESC',
}

export class ListRecommendationsQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  caseType?: string;

  @IsOptional()
  @IsEnum(RecommendationAssignmentStatus)
  assignmentStatus?: RecommendationAssignmentStatus;

  @IsOptional()
  @IsEnum(RecommendationCompletionFilter)
  completionStatus?: RecommendationCompletionFilter;

  @IsOptional()
  @IsUUID()
  responsibleUserId?: string;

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
  @Transform(({ value }) => {
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    return value;
  })
  @IsBoolean()
  overdue?: boolean;

  @IsOptional()
  @IsEnum(RecommendationSortBy)
  sortBy?: RecommendationSortBy;

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.toUpperCase() : value,
  )
  @IsEnum(SortOrder)
  order?: SortOrder;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}
