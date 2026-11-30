import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class EligibleRecommendationAssigneeResponseDto {
  @ApiProperty({ format: 'uuid' })
  organizationAssignmentId: string;

  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty()
  firstName: string;

  @ApiProperty()
  lastName: string;

  @ApiProperty()
  email: string;

  @ApiPropertyOptional({ nullable: true })
  phoneNumber: string | null;
}
