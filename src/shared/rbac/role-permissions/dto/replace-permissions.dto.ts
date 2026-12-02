import { ArrayUnique, IsArray, IsUUID } from 'class-validator';

// The role's complete permission set; an empty list removes them all.
export class ReplacePermissionsDto {
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  permissionIds: string[];
}
