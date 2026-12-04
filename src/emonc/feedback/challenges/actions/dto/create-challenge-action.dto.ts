
import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateChallengeActionDto {
  @IsUUID()
  challengeId: string;

  @IsUUID()
  assignedToId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsString()
  @IsNotEmpty()
  description: string;

  @IsOptional()
  @IsString()
  expectedOutcome?: string;

  @IsDateString()
  dueDate: string;
}
