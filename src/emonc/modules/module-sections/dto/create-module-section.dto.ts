
import {
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateModuleSectionDto {
  @IsUUID()
  trainingModuleId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsInt()
  @Min(1)
  displayOrder: number;
  @IsOptional()
@IsObject()
content?: {
  blocks: Array<{
    type: string;
    [key: string]: unknown;
  }>;
};
}
