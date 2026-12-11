
import { Transform, Type } from 'class-transformer';

import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  IsUrl,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

import { LearningMaterialType } from '../enums/learning-material-type.enum.js';

export class CreateLearningMaterialDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsUUID()
  trainingModuleId: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  description?: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsEnum(LearningMaterialType)
  type: LearningMaterialType;

  // Required for VIDEO materials.
  @ValidateIf((dto) => dto.type === LearningMaterialType.VIDEO)
  @IsUrl()
  @IsNotEmpty()
  externalUrl?: string;

  // Required for VIDEO materials to support playback tracking.
  @ValidateIf((dto) => dto.type === LearningMaterialType.VIDEO)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  durationSeconds?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  displayOrder?: number;
}
