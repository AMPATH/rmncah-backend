import { PartialType } from '@nestjs/mapped-types';
import { CreateFindingDto } from './create-finding.dto.js';

export class UpdateFindingDto extends PartialType(CreateFindingDto) {}