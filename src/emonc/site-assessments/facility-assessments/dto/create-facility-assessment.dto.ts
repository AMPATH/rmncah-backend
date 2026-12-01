import { IsUUID } from 'class-validator';

export class CreateFacilityAssessmentDto {
  @IsUUID()
  facilityId: string;

  @IsUUID()
  templateId: string;
}