import { Allow, IsUUID } from 'class-validator';

export class AssessmentResponseDto {
  @IsUUID()
  questionId: string;

  @Allow()
  answer: unknown;
}