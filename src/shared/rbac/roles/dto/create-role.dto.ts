import {
  ArrayUnique,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Matches,
} from 'class-validator';

import { SystemModule } from '../../enum/system-module.enum.js';
import { RoleScopeType } from '../../enum/role-scope-type.enum.js';
import { OrganizationLevel } from '../../../user-organization-assignments/enum/organization-level.enum.js';

export class CreateRoleDto {
  // Optional: when omitted, the service generates a code from the role name.
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  @Matches(/^[A-Z][A-Z0-9_]*$/, {
    message: 'Role code must contain uppercase letters, numbers and underscores only.',
  })
  code?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsEnum(SystemModule)
  module: SystemModule;

  @IsEnum(RoleScopeType)
  scopeType: RoleScopeType;

  @IsOptional()
  @IsEnum(OrganizationLevel)
  organizationLevel?: OrganizationLevel;

  // An empty array is valid: a role may initially have no privileges.
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  permissionIds: string[];
}
