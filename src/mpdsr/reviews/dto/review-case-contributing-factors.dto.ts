import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class ReviewCaseContributingFactorsDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  contributingFactorIds: string[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  remarks?: string;
}
