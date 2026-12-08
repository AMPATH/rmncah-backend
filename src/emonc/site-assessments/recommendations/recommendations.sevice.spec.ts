import { ForbiddenException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import type { AuditService } from '../../../shared/audit/audit.service.js';

import { RecommendationsService } from './recommendations.service.js';
import { FacilityAssessmentsService } from '../facility-assessments/facility-assessments.service.js';
import { Finding } from '../findings/entities/finding.entity.js';
import { Recommendation } from './entities/recommendation.entity.js';
import { CreateRecommendationDto } from './dto/create-recommendation.dto.js';

describe('RecommendationsService', () => {
  const accessDenied = new ForbiddenException('Facility access denied');

  const facilityAssessmentsService = {
    findOne: vi.fn(),
  };

  const recommendationRepository = {
    create: vi.fn(),
    save: vi.fn(),
    find: vi.fn(),
    findOne: vi.fn(),
  };

  const findingRepository = {
    findOne: vi.fn(),
  };

  let service: RecommendationsService;

  beforeEach(() => {
    vi.clearAllMocks();

    service = new RecommendationsService(
      facilityAssessmentsService as unknown as FacilityAssessmentsService,
      recommendationRepository as unknown as Repository<Recommendation>,
      findingRepository as unknown as Repository<Finding>,
      { record: vi.fn(), recordSafe: vi.fn() } as unknown as AuditService,
    );
  });

  it('denies recommendation creation when facility access is rejected', async () => {
    findingRepository.findOne.mockResolvedValue({
      id: 'finding-1',
      facilityAssessmentId: 'assessment-1',
      status: 'OPEN',
    });
    facilityAssessmentsService.findOne.mockRejectedValue(accessDenied);

    await expect(
      service.create(
        {
          findingId: 'finding-1',
          title: 'Provide missing equipment',
          description: 'Ensure the facility has the required equipment',
        } as CreateRecommendationDto,
        'user-1',
        'assignment-1',
      ),
    ).rejects.toThrow(accessDenied);

    expect(facilityAssessmentsService.findOne).toHaveBeenCalledWith(
      'assessment-1',
      'user-1',
      'assignment-1',
    );
    expect(recommendationRepository.create).not.toHaveBeenCalled();
    expect(recommendationRepository.save).not.toHaveBeenCalled();
  });

  it('denies access to an existing recommendation from another facility', async () => {
    recommendationRepository.findOne.mockResolvedValue({
      id: 'recommendation-1',
      finding: {
        id: 'finding-1',
        facilityAssessmentId: 'assessment-1',
      },
    });
    facilityAssessmentsService.findOne.mockRejectedValue(accessDenied);

    await expect(
      service.findOne('recommendation-1', 'user-1', 'assignment-2'),
    ).rejects.toThrow(accessDenied);

    expect(facilityAssessmentsService.findOne).toHaveBeenCalledWith(
      'assessment-1',
      'user-1',
      'assignment-2',
    );
  });

  it('creates a recommendation after facility access is confirmed', async () => {
    const finding = {
      id: 'finding-1',
      facilityAssessmentId: 'assessment-1',
      status: 'OPEN',
    };
    const savedRecommendation = { id: 'recommendation-1' };

    findingRepository.findOne.mockResolvedValue(finding);
    facilityAssessmentsService.findOne.mockResolvedValue({
      id: 'assessment-1',
    });
    recommendationRepository.create.mockReturnValue({
      title: 'Provide missing equipment',
    });
    recommendationRepository.save.mockResolvedValue(savedRecommendation);

    await expect(
      service.create(
        {
          findingId: 'finding-1',
          title: 'Provide missing equipment',
          description: 'Ensure the facility has the required equipment',
        } as CreateRecommendationDto,
        'user-1',
        'assignment-1',
      ),
    ).resolves.toBe(savedRecommendation);

    expect(facilityAssessmentsService.findOne).toHaveBeenCalledWith(
      'assessment-1',
      'user-1',
      'assignment-1',
    );
    expect(recommendationRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        findingId: 'finding-1',
        title: 'Provide missing equipment',
      }),
    );
    expect(recommendationRepository.save).toHaveBeenCalled();
  });

});
