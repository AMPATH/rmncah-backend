import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

import { FeedbackStatus } from '../enums/feedback-status.enum.js';

export class ReviewFeedbackDto {
  @IsEnum(FeedbackStatus)
  status: FeedbackStatus;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  response?: string;
}