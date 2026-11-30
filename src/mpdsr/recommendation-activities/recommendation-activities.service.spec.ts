import { Test, TestingModule } from '@nestjs/testing';
import { RecommendationActivitiesService } from './recommendation-activities.service.js';

describe('RecommendationActivitiesService', () => {
  let service: RecommendationActivitiesService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [RecommendationActivitiesService],
    }).compile();

    service = module.get<RecommendationActivitiesService>(RecommendationActivitiesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
