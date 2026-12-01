
import { IsUUID } from 'class-validator';

export class AssessmentResponseDto {
  @IsUUID()
  id: string;

  @IsUUID()
  questionId: string;

  answer: unknown | null;

  createdAt: Date;

  updatedAt: Date;
}
