import { Test, TestingModule } from '@nestjs/testing';
import { RecommendationEscalationsController } from './recommendation-escalations.controller.js';

describe('RecommendationEscalationsController', () => {
  let controller: RecommendationEscalationsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [RecommendationEscalationsController],
    }).compile();

    controller = module.get<RecommendationEscalationsController>(RecommendationEscalationsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
