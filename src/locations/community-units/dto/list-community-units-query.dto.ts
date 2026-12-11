import { IsBooleanString, IsIn, IsOptional, IsUUID } from 'class-validator';

import { ListQueryDto } from '../../../common/dto/list-query.dto.js';

export class ListCommunityUnitsQueryDto extends ListQueryDto {
  @IsOptional()
  @IsUUID()
  countyId?: string;

  @IsOptional()
  @IsUUID()
  subCountyId?: string;

  @IsOptional()
  @IsIn(['active', 'inactive', 'all'])
  status?: 'active' | 'inactive' | 'all';

  @IsOptional()
  @IsUUID()
  facilityId?: string;

  @IsOptional()
  @IsBooleanString()
  isActive?: string;
}
