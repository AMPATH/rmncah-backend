
import {
  IsBoolean,
  IsNumber,
  IsOptional,
  Min,
} from 'class-validator';

export class UpdateMaterialProgressDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  lastPositionSeconds?: number;

  @IsOptional()
  @IsBoolean()
  isCompleted?: boolean;
}
