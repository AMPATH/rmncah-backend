import {
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class CreateEscalationMatrixDto {
  @IsUUID()
  facilityId!: string;

  @IsUUID()
  escalateToUserId!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  acceptanceDays?: number;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'activeFrom must use YYYY-MM-DD format.',
  })
  activeFrom?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'activeTo must use YYYY-MM-DD format.',
  })
  activeTo?: string;
}
