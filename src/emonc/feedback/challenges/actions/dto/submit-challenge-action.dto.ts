
import {
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';

export class SubmitChallengeActionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  completionNotes: string;
}
