import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsUUID,
} from 'class-validator';

import { PermissionEffect } from '../../enum/permission-effect.enum.js';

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

  // GRANT (the default) adds the permission; REMOVE takes away one their roles give.
  @IsOptional()
  @IsEnum(PermissionEffect)
  effect?: PermissionEffect;
}
