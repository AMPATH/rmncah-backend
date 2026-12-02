import {
  ArrayUnique,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

import { SystemModule } from '../../enum/system-module.enum.js';
import { RoleScopeType } from '../../enum/role-scope-type.enum.js';
import { OrganizationLevel } from '../../../user-organization-assignments/enum/organization-level.enum.js';

export class UpdateRoleDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @IsOptional()
  @IsEnum(SystemModule)
  module?: SystemModule;

  @IsOptional()
  @IsEnum(RoleScopeType)
  scopeType?: RoleScopeType;

  @IsOptional()
  @IsEnum(OrganizationLevel)
  organizationLevel?: OrganizationLevel | null;

  // When supplied, this replaces the role's complete permission selection.
  // An empty array removes all permissions.
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  permissionIds?: string[];
}
