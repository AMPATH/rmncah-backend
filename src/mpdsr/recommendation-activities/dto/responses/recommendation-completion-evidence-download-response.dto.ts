import { ApiProperty } from '@nestjs/swagger';

export class RecommendationCompletionEvidenceDownloadResponseDto {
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

  @ApiProperty({
    description: 'Short-lived signed URL for downloading the private evidence file.',
    format: 'uri',
  })
  downloadUrl: string;
}
