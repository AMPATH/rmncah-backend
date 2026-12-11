import { IsUUID } from 'class-validator';

export class CreateTrainingNeedsAssessmentDto {
  @IsUUID()
  facilityAssessmentId: string;
}