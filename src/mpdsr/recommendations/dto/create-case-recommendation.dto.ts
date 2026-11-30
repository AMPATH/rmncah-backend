import {
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateCaseRecommendationDto {
  @IsUUID()
  caseContributingFactorId: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, {
    message: 'Recommendation must contain at least one non-whitespace character.',
  })
  @MaxLength(2000)
  recommendation: string;
}
