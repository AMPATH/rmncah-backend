import { IsBoolean, IsOptional } from 'class-validator';

export class DeactivateFacilityDto {
  @IsOptional()
  @IsBoolean()
  confirm?: boolean;
}
