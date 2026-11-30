import { ApiProperty } from '@nestjs/swagger';

export class RecommendationActivityResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  assignmentId: string;

  @ApiProperty({ type: String, format: 'date' })
  activityDate: string;

  @ApiProperty()
  description: string;

  @ApiProperty({ type: Number, nullable: true, minimum: 0, maximum: 100 })
  progressPercentage: number | null;

  @ApiProperty({ format: 'uuid' })
  createdBy: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}
