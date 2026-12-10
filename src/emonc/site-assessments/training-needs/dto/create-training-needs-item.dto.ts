import {
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

import { TrainingNeedsClassification } from '../enums/training-needs-classification.enum.js';

export class CreateTrainingNeedsItemDto {
  @IsUUID()
  recommendationId: string;

  @IsOptional()
  @IsEnum(TrainingNeedsClassification)
  classification?: TrainingNeedsClassification;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  justification?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetCadres?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  competencies?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  learningObjectives?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  interventionDetails?: string;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  trainingModuleIds?: string[];
}