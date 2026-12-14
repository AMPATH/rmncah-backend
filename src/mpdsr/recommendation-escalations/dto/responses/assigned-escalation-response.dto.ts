import { ApiProperty } from '@nestjs/swagger';

import {
  RecommendationEscalationStatus,
  RecommendationEscalationType,
} from '../../enums/recommendation-escalation.enum.js';

import {
  RecommendationAssignmentLevel,
  RecommendationAssignmentStatus,
  RecommendationClassification,
} from '../../../recommendation-assignments/enums/recommendation-assignment.enum.js';

export class AssignedEscalationResponseDto {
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

  @ApiProperty({ format: 'uuid' })
  recommendationId: string;

  @ApiProperty()
  recommendation: string;

  @ApiProperty({ format: 'uuid' })
  caseId: string;

  @ApiProperty()
  caseNumber: string;

  @ApiProperty({ enum: RecommendationClassification })
  classification: RecommendationClassification;

  @ApiProperty({ enum: RecommendationAssignmentLevel })
  targetLevel: RecommendationAssignmentLevel;

  @ApiProperty({ type: String, format: 'date' })
  dueDate: string;

  @ApiProperty({ enum: RecommendationAssignmentStatus })
  assignmentStatus: RecommendationAssignmentStatus;

  @ApiProperty({ format: 'uuid' })
  responsibleUserId: string;

  @ApiProperty()
  responsibleUserName: string;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  facilityId: string | null;
}
