import { PartialType } from '@nestjs/mapped-types';
import { CreateTrainingNeedsItemDto } from './create-training-needs-item.dto.js';

export class UpdateTrainingNeedsItemDto extends PartialType(
  CreateTrainingNeedsItemDto,
) {}