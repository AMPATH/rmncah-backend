import { IsEnum } from 'class-validator';
import { RecommendationStatus } from '../enums/recommendations.enum.js';




export class UpdateRecommendationStatusDto {
  @IsEnum(RecommendationStatus)
  status: RecommendationStatus;
}
