import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RefreshTokenDto {
  @ApiProperty({
    description: 'Valid refresh token used to obtain new authentication tokens.',
    maxLength: 128,
    example: 'refresh-token-placeholder',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  refreshToken: string;
}
