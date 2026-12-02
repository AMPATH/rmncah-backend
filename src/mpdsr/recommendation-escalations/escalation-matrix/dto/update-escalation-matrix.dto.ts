import {
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

export class UpdateEscalationMatrixDto {
  @IsOptional()
  @IsUUID()
  escalateToUserId?: string;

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

  // Send null to make the entry open-ended again.
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'activeTo must use YYYY-MM-DD format.',
  })
  activeTo?: string | null;
}
