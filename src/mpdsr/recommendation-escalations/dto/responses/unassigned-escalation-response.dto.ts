import { ApiProperty } from '@nestjs/swagger';

import {
  RecommendationEscalationStatus,
  RecommendationEscalationType,
} from '../../enums/recommendation-escalation.enum.js';

import { RecommendationAssignmentLevel } from '../../../recommendation-assignments/enums/recommendation-assignment.enum.js';

export class UnassignedEscalationResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  assignmentId: string;

  @ApiProperty({ enum: RecommendationEscalationType })
  type: RecommendationEscalationType;

  @ApiProperty({ enum: RecommendationEscalationStatus })
  status: RecommendationEscalationStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  escalatedAt: Date;

  @ApiProperty({ enum: RecommendationAssignmentLevel })
  targetLevel: RecommendationAssignmentLevel;

  @ApiProperty({ type: String, format: 'date' })
  dueDate: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  facilityId: string | null;

  @ApiProperty({ type: String, nullable: true })
  facilityName: string | null;
}
