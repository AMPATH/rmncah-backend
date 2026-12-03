
import { PartialType } from '@nestjs/mapped-types';
import { CreateChallengeActionDto } from './create-challenge-action.dto.js';

export class UpdateChallengeActionDto extends PartialType(
  CreateChallengeActionDto,
) {}
