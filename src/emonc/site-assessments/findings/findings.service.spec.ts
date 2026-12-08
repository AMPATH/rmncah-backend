import { ForbiddenException } from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';
import type { AuditService } from '../../../shared/audit/audit.service.js';

import { FindingsService } from './findings.service.js';
import { FacilityAssessmentsService } from '../facility-assessments/facility-assessments.service.js';
import { Finding } from './entities/finding.entity.js';
import { Recommendation } from '../recommendations/entities/recommendation.entity.js';
import { FacilityAssessment } from '../facility-assessments/entities/facility-assessment.entity/facility-assessment.entity.js';
import { AssessmentSection } from '../templates/entities/assessment-section.entity.js';
import { AssessmentQuestion } from '../templates/entities/assessment-question.entity.js';
import { AssessmentResponse } from '../responses/entities/assessment-response.entity.js';
import { CreateFindingDto } from './dto/create-finding.dto.js';

describe('FindingsService', () => {
  const accessDenied = new ForbiddenException('Facility access denied');

  const facilityAssessmentsService = {
    findOne: vi.fn(),
  };

  const findingRepository = {
    create: vi.fn(),
    save: vi.fn(),
    find: vi.fn(),
    findOne: vi.fn(),
    delete: vi.fn(),
  };

  const assessmentRepository = {
    findOne: vi.fn(),
  };

  const sectionRepository = {
    findOne: vi.fn(),
  };

  const questionRepository = {
    findOne: vi.fn(),
  };

  const responseRepository = {
    find: vi.fn(),
  };

  const dataSource = {
    transaction: vi.fn(),
  };

  let service: FindingsService;

  beforeEach(() => {
    vi.clearAllMocks();

    service = new FindingsService(
      facilityAssessmentsService as unknown as FacilityAssessmentsService,
      dataSource as unknown as DataSource,
      findingRepository as unknown as Repository<Finding>,
      assessmentRepository as unknown as Repository<FacilityAssessment>,
      sectionRepository as unknown as Repository<AssessmentSection>,
      questionRepository as unknown as Repository<AssessmentQuestion>,
      responseRepository as unknown as Repository<AssessmentResponse>,
    { record: vi.fn(), recordSafe: vi.fn() } as unknown as AuditService,
    );
  });

  it('denies manual finding creation when facility access is rejected', async () => {
    assessmentRepository.findOne.mockResolvedValue({
      id: 'assessment-1',
      status: 'DRAFT',
      templateId: 'template-1',
    });
    facilityAssessmentsService.findOne.mockRejectedValue(accessDenied);

    await expect(
      service.create(
        {
          facilityAssessmentId: 'assessment-1',
          title: 'Missing equipment',
          description: 'Equipment is unavailable',
        } as CreateFindingDto,
        'user-1',
        'assignment-1',
      ),
    ).rejects.toThrow(accessDenied);

    expect(facilityAssessmentsService.findOne).toHaveBeenCalledWith(
      'assessment-1',
      'user-1',
      'assignment-1',
    );
    expect(findingRepository.create).not.toHaveBeenCalled();
    expect(findingRepository.save).not.toHaveBeenCalled();
  });

  it('generates automatic findings without requiring a user session', async () => {
    assessmentRepository.findOne.mockResolvedValue({
      id: 'assessment-1',
      status: 'DRAFT',
      templateId: 'template-1',
    });
    sectionRepository.findOne.mockResolvedValue({
      id: 'section-1',
      templateId: 'template-1',
      isActive: true,
    });
    responseRepository.find.mockResolvedValue([]);

    const transactionFindingRepository = {
      find: vi.fn().mockResolvedValue([]),
      delete: vi.fn().mockResolvedValue(undefined),
      save: vi.fn(),
    };

    const transactionRecommendationRepository = {
      find: vi.fn().mockResolvedValue([]),
    };

    dataSource.transaction.mockImplementation(
      async (callback: (manager: unknown) => Promise<unknown>) =>
        callback({
          getRepository: (entity: unknown) => {
            if (entity === Finding) {
              return transactionFindingRepository;
            }

            if (entity === Recommendation) {
              return transactionRecommendationRepository;
            }

            throw new Error('Unexpected transaction repository');
          },
        }),
    );

    await expect(
      service.generateAutomaticFindings('assessment-1', 'section-1'),
    ).resolves.toEqual([]);

    expect(facilityAssessmentsService.findOne).not.toHaveBeenCalled();
    expect(transactionFindingRepository.find).toHaveBeenCalledWith({
      where: {
        facilityAssessmentId: 'assessment-1',
        sectionId: 'section-1',
        source: 'AUTOMATIC',
      },
    });
    expect(transactionRecommendationRepository.find).not.toHaveBeenCalled();
    expect(transactionFindingRepository.delete).not.toHaveBeenCalled();
    expect(transactionFindingRepository.save).not.toHaveBeenCalled();
  });


  it('preserves and reopens a recommendation-linked finding when its gap remains', async () => {
    const existingFinding = {
      id: 'finding-1',
      facilityAssessmentId: 'assessment-1',
      sectionId: 'section-1',
      questionId: 'question-1',
      title: 'Old title',
      description: 'Old description',
      source: 'AUTOMATIC',
      status: 'ADDRESSED',
    };

    assessmentRepository.findOne.mockResolvedValue({
      id: 'assessment-1',
      status: 'DRAFT',
      templateId: 'template-1',
    });
    sectionRepository.findOne.mockResolvedValue({
      id: 'section-1',
      templateId: 'template-1',
      isActive: true,
    });
    responseRepository.find.mockResolvedValue([
      {
        answer: 'NO',
        question: {
          id: 'question-1',
          code: 'Q1',
          question: 'Is the required service available?',
          type: 'YES_NO',
          configuration: {},
        },
      },
    ]);

    findingRepository.create.mockImplementation(
      (values: Partial<Finding>) => values as Finding,
    );

    const transactionFindingRepository = {
      find: vi.fn().mockResolvedValue([existingFinding]),
      delete: vi.fn(),
      save: vi.fn().mockImplementation(async (items) => items),
    };

    const transactionRecommendationRepository = {
      find: vi.fn().mockResolvedValue([{ findingId: 'finding-1' }]),
    };

    dataSource.transaction.mockImplementation(
      async (callback: (manager: unknown) => Promise<unknown>) =>
        callback({
          getRepository: (entity: unknown) => {
            if (entity === Finding) return transactionFindingRepository;
            if (entity === Recommendation) return transactionRecommendationRepository;
            throw new Error('Unexpected transaction repository');
          },
        }),
    );

    const result = await service.generateAutomaticFindings(
      'assessment-1',
      'section-1',
    );

    expect(transactionFindingRepository.delete).not.toHaveBeenCalled();
    expect(transactionFindingRepository.save).toHaveBeenCalledTimes(1);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: 'finding-1',
      questionId: 'question-1',
      status: 'OPEN',
      title: 'Q1: Gap identified',
    });
  });

  it('retains a recommendation-linked finding as addressed when its gap is resolved', async () => {
    const existingFinding = {
      id: 'finding-2',
      facilityAssessmentId: 'assessment-1',
      sectionId: 'section-1',
      questionId: 'question-1',
      title: 'Previously identified gap',
      description: 'Previously unavailable service',
      source: 'AUTOMATIC',
      status: 'OPEN',
    };

    assessmentRepository.findOne.mockResolvedValue({
      id: 'assessment-1',
      status: 'DRAFT',
      templateId: 'template-1',
    });
    sectionRepository.findOne.mockResolvedValue({
      id: 'section-1',
      templateId: 'template-1',
      isActive: true,
    });
    responseRepository.find.mockResolvedValue([]);

    const transactionFindingRepository = {
      find: vi.fn().mockResolvedValue([existingFinding]),
      delete: vi.fn(),
      save: vi.fn().mockImplementation(async (items) => items),
    };

    const transactionRecommendationRepository = {
      find: vi.fn().mockResolvedValue([{ findingId: 'finding-2' }]),
    };

    dataSource.transaction.mockImplementation(
      async (callback: (manager: unknown) => Promise<unknown>) =>
        callback({
          getRepository: (entity: unknown) => {
            if (entity === Finding) return transactionFindingRepository;
            if (entity === Recommendation) return transactionRecommendationRepository;
            throw new Error('Unexpected transaction repository');
          },
        }),
    );

    const result = await service.generateAutomaticFindings(
      'assessment-1',
      'section-1',
    );

    expect(transactionFindingRepository.delete).not.toHaveBeenCalled();
    expect(transactionFindingRepository.save).toHaveBeenCalledTimes(1);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: 'finding-2',
      status: 'ADDRESSED',
    });
  });

  it('deletes a resolved automatic finding when no recommendation depends on it', async () => {
    const existingFinding = {
      id: 'finding-3',
      facilityAssessmentId: 'assessment-1',
      sectionId: 'section-1',
      questionId: 'question-1',
      source: 'AUTOMATIC',
      status: 'OPEN',
    };

    assessmentRepository.findOne.mockResolvedValue({
      id: 'assessment-1',
      status: 'DRAFT',
      templateId: 'template-1',
    });
    sectionRepository.findOne.mockResolvedValue({
      id: 'section-1',
      templateId: 'template-1',
      isActive: true,
    });
    responseRepository.find.mockResolvedValue([]);

    const transactionFindingRepository = {
      find: vi.fn().mockResolvedValue([existingFinding]),
      delete: vi.fn().mockResolvedValue(undefined),
      save: vi.fn(),
    };

    const transactionRecommendationRepository = {
      find: vi.fn().mockResolvedValue([]),
    };

    dataSource.transaction.mockImplementation(
      async (callback: (manager: unknown) => Promise<unknown>) =>
        callback({
          getRepository: (entity: unknown) => {
            if (entity === Finding) return transactionFindingRepository;
            if (entity === Recommendation) return transactionRecommendationRepository;
            throw new Error('Unexpected transaction repository');
          },
        }),
    );

    const result = await service.generateAutomaticFindings(
      'assessment-1',
      'section-1',
    );

    expect(transactionFindingRepository.delete).toHaveBeenCalledTimes(1);
    expect(transactionFindingRepository.save).not.toHaveBeenCalled();
    expect(result).toEqual([]);
  });

  it('creates a manual finding after facility access is confirmed', async () => {
    const assessment = {
      id: 'assessment-1',
      status: 'DRAFT',
      templateId: 'template-1',
    };
    const savedFinding = { id: 'finding-1' };

    assessmentRepository.findOne.mockResolvedValue(assessment);
    facilityAssessmentsService.findOne.mockResolvedValue(assessment);
    findingRepository.create.mockReturnValue({ title: 'Missing equipment' });
    findingRepository.save.mockResolvedValue(savedFinding);

    await expect(
      service.create(
        {
          facilityAssessmentId: 'assessment-1',
          title: 'Missing equipment',
          description: 'Equipment is unavailable',
        } as CreateFindingDto,
        'user-1',
        'assignment-1',
      ),
    ).resolves.toBe(savedFinding);

    expect(facilityAssessmentsService.findOne).toHaveBeenCalledWith(
      'assessment-1',
      'user-1',
      'assignment-1',
    );
    expect(findingRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        facilityAssessmentId: 'assessment-1',
        title: 'Missing equipment',
        source: 'MANUAL',
        status: 'OPEN',
      }),
    );
    expect(findingRepository.save).toHaveBeenCalled();
  });

});
