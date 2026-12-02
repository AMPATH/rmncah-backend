import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsOptional,
  IsUUID,
} from 'class-validator';

import { CreateUserDto } from './create-user.dto.js';

export class CreateEmoncMentorMenteeDto extends CreateUserDto {
  @ApiProperty({
    description: 'UUID of the facility selected from the authorised county.',
    format: 'uuid',
  })
  @IsUUID()
  facilityId: string;

  @ApiProperty({
    description: 'EmONC role to assign to the user at the selected facility.',
    enum: ['MENTOR', 'MENTEE'],
  })
  @IsIn(['MENTOR', 'MENTEE'])
  roleCode: 'MENTOR' | 'MENTEE';

  @ApiPropertyOptional({
    description: 'Optional expiry date for the facility role assignment.',
    example: '2027-12-31',
  })
  @IsOptional()
  @IsDateString()
  roleExpiresAt?: string;
}
