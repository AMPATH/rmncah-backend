import { Test, TestingModule } from '@nestjs/testing';
import { RecommendationActivitiesController } from './recommendation-activities.controller.js';

describe('RecommendationActivitiesController', () => {
  let controller: RecommendationActivitiesController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [RecommendationActivitiesController],
    }).compile();

    controller = module.get<RecommendationActivitiesController>(RecommendationActivitiesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
