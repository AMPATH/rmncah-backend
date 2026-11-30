import {
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class SubmitRecommendationCompletionDto {
  @IsString()
  @MinLength(10)
  @Matches(/\S/, {
    message: 'Completion summary must contain non-whitespace characters.',
  })
  @MaxLength(10000)
  completionSummary: string;
}
