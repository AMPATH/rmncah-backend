import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateRecommendationActivityDto {
  @IsDateString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'activityDate must be a calendar date in YYYY-MM-DD format.',
  })
  activityDate: string;

  @IsString()
  @MinLength(3)
  @MaxLength(5000)
  description: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  progressPercentage?: number;
}
