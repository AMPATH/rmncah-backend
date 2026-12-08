import {
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { vi } from 'vitest';

import { CohortModuleAssignmentsService } from './cohort-module-assignments.service.js';
import { CohortModuleAssignment } from './entities/cohort-module-assignment.entity.js';
import { Cohort } from '../entities/cohort.entity.js';
import { TrainingModule } from '../../modules/training-modules/entities/training-module.entity.js';
import { User } from '../../../shared/users/entities/user.entity.js';

describe('CohortModuleAssignmentsService', () => {
  let service: CohortModuleAssignmentsService;

  const cohortRepository = {
    findOne: vi.fn(),
  };

  const assignmentRepository = {
    createQueryBuilder: vi.fn(),
  };

  const trainingModuleRepository = {};
  const userRepository = {};

  const queryBuilder = {
    leftJoinAndSelect: vi.fn(),
    where: vi.fn(),
    orderBy: vi.fn(),
    addOrderBy: vi.fn(),
    getMany: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    queryBuilder.leftJoinAndSelect.mockReturnThis();
    queryBuilder.where.mockReturnThis();
    queryBuilder.orderBy.mockReturnThis();
    queryBuilder.addOrderBy.mockReturnThis();
    queryBuilder.getMany.mockResolvedValue([]);

    assignmentRepository.createQueryBuilder.mockReturnValue(queryBuilder);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CohortModuleAssignmentsService,
        {
          provide: getRepositoryToken(CohortModuleAssignment),
          useValue: assignmentRepository,
        },
        {
          provide: getRepositoryToken(Cohort),
          useValue: cohortRepository,
        },
        {
          provide: getRepositoryToken(TrainingModule),
          useValue: trainingModuleRepository,
        },
        {
          provide: getRepositoryToken(User),
          useValue: userRepository,
        },
      ],
    }).compile();

    service = module.get<CohortModuleAssignmentsService>(
      CohortModuleAssignmentsService,
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findByCohort', () => {
    const cohortId = 'cohort-1';
    const mentorId = 'mentor-1';

    it('allows the assigned mentor to view cohort module assignments', async () => {
      const assignments = [
        { id: 'assignment-1' },
        { id: 'assignment-2' },
      ];

      cohortRepository.findOne.mockResolvedValue({
        id: cohortId,
        mentorId,
      });

      queryBuilder.getMany.mockResolvedValue(assignments);

      const result = await service.findByCohort(cohortId, mentorId);

      expect(cohortRepository.findOne).toHaveBeenCalledWith({
        where: { id: cohortId },
      });
      expect(assignmentRepository.createQueryBuilder).toHaveBeenCalledWith(
        'assignment',
      );
      expect(result).toEqual(assignments);
    });

    it('rejects a mentor attempting to view another mentor’s cohort assignments', async () => {
      cohortRepository.findOne.mockResolvedValue({
        id: cohortId,
        mentorId: 'different-mentor',
      });

      await expect(
        service.findByCohort(cohortId, mentorId),
      ).rejects.toThrow(ForbiddenException);

      // Do not query assignments after ownership has failed.
      expect(assignmentRepository.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('returns not found when the cohort does not exist', async () => {
      cohortRepository.findOne.mockResolvedValue(null);

      await expect(
        service.findByCohort(cohortId, mentorId),
      ).rejects.toThrow(NotFoundException);

      expect(assignmentRepository.createQueryBuilder).not.toHaveBeenCalled();
    });
  });
});
