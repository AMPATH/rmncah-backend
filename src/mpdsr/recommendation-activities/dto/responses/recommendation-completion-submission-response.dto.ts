import { ApiProperty } from '@nestjs/swagger';

import { RecommendationCompletionStatus } from '../../enums/recommendation-completion-status.enum.js';

export class RecommendationCompletionEvidenceResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  originalFilename: string;

  @ApiProperty()
  contentType: string;

  @ApiProperty()
  sizeBytes: number;

  @ApiProperty({ type: String, format: 'date-time' })
  uploadedAt: Date;
}

export class RecommendationCompletionSubmissionResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  assignmentId: string;

  @ApiProperty()
  completionSummary: string;

  @ApiProperty({ enum: RecommendationCompletionStatus })
  status: RecommendationCompletionStatus;

  @ApiProperty({ format: 'uuid' })
  submittedBy: string;

  @ApiProperty({ type: String, format: 'date-time' })
  submittedAt: Date;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  reviewedBy: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  reviewedAt: Date | null;

  @ApiProperty({ type: String, nullable: true })
  reviewRemarks: string | null;

  @ApiProperty({
    type: [RecommendationCompletionEvidenceResponseDto],
    required: false,
  })
  evidence: RecommendationCompletionEvidenceResponseDto[];
}
