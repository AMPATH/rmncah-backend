import {
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

import { RecommendationCompletionDecision } from '../enums/recommendation-completion-status.enum.js';

export class VerifyRecommendationCompletionDto {
  @IsEnum(RecommendationCompletionDecision)
  decision: RecommendationCompletionDecision;

  @ValidateIf(
    (dto: VerifyRecommendationCompletionDto) =>
      dto.decision === RecommendationCompletionDecision.RETURN,
  )
  @IsString()
  @MinLength(3)
  @Matches(/\S/, {
    message: 'Return remarks must contain non-whitespace characters.',
  })
  @MaxLength(3000)
  remarks: string;

  @IsOptional()
  @ValidateIf(
    (dto: VerifyRecommendationCompletionDto) =>
      dto.decision === RecommendationCompletionDecision.VERIFY,
  )
  @IsString()
  @MaxLength(3000)
  optionalRemarks?: string;
}
