import { Test, TestingModule } from '@nestjs/testing';
import { RecommendationEscalationsService } from './recommendation-escalations.service.js';

describe('RecommendationEscalationsService', () => {
  let service: RecommendationEscalationsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [RecommendationEscalationsService],
    }).compile();

    service = module.get<RecommendationEscalationsService>(RecommendationEscalationsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
