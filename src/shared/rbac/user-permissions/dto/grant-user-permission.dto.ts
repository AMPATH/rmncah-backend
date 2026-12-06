import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsUUID,
} from 'class-validator';

export class GrantUserPermissionDto {
  @IsUUID('4')
  @IsNotEmpty()
  userId: string;

  @IsUUID('4')
  @IsNotEmpty()
  permissionId: string;

  @IsOptional()
  @IsUUID('4')
  organizationAssignmentId?: string;

  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}
