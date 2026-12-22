
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CohortsService } from './cohorts.service.js';

import { Cohort } from './entities/cohort.entity.js';
import { CohortMentee } from './entities/cohort-mentee.entity.js';
import { CohortTransferRequest } from './entities/cohort-transfer-request.entity.js';
import { CohortModuleAssignment } from './cohort-module-assignments/entities/cohort-module-assignment.entity.js';

import { Progress } from '../progress/entities/progress.entity.js';

import { Facility } from '../../facilities/entities/facility.entity.js';
import { User } from '../../shared/users/entities/user.entity.js';
import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';

import {
  CohortStatus,
  CohortMembershipStatus,
} from './enum/cohorts.enum.js';

import { AccountStatus } from '../../shared/users/enum/users.enum.js';

describe('CohortsService - progress initialization', () => {
  let service: CohortsService;
  let manager: any;
  let repositories: Map<unknown, any>;

  let dataSource: any;
  let progressService: any;
  let notificationsService: any;
  let audit: any;

  const mentee = {
    id: 'mentee-1',
    firstName: 'Test',
    lastName: 'Mentee',
    status: AccountStatus.ACTIVE,
  };

  const cohort = {
    id: 'cohort-1',
    name: 'Test cohort',
    mentorId: 'mentor-1',
    status: CohortStatus.ACTIVE,
  };

  const assignments = [
    { id: 'assignment-1', cohortId: 'cohort-1' },
    { id: 'assignment-2', cohortId: 'cohort-1' },
  ];

  const createQueryBuilder = () => {
    const queryBuilder: any = {};

    const methods = [
      'innerJoin',
      'where',
      'andWhere',
      'select',
      'orderBy',
    ];

    for (const method of methods) {
      queryBuilder[method] = vi.fn(() => queryBuilder);
    }

    queryBuilder.getCount = vi.fn().mockResolvedValue(1);
    queryBuilder.getRawOne = vi.fn().mockResolvedValue({
      countyId: 'county-1',
    });

    return queryBuilder;
  };

  beforeEach(() => {
    vi.clearAllMocks();

    repositories = new Map();

    const createRepository = () => ({
      findOne: vi.fn(),
      find: vi.fn(),
      create: vi.fn((value: any) => value),
      save: vi.fn(async (_entity: any, value?: any) =>
        value ?? _entity,
      ),
      createQueryBuilder: vi.fn(() => createQueryBuilder()),
    });

    const entities = [
      Cohort,
      CohortMentee,
      CohortTransferRequest,
      CohortModuleAssignment,
      Progress,
      Facility,
      User,
      UserRoleAssignment,
    ];

    for (const entity of entities) {
      repositories.set(entity, createRepository());
    }

    manager = {
      findOne: vi.fn(),
      save: vi.fn(async (_entity: any, value: any) => value),
      create: vi.fn((_entity: any, value: any) => value),
      getRepository: vi.fn((entity: unknown) =>
        repositories.get(entity),
      ),
    };

    dataSource = {
      transaction: vi.fn(async (callback: any) =>
        callback(manager),
      ),
      getRepository: vi.fn((entity: unknown) =>
        repositories.get(entity),
      ),
    };

    progressService = {
      initializeMenteeAssignmentProgress: vi.fn()
        .mockResolvedValue({ id: 'progress-1' }),
    };

    notificationsService = {
      createNotification: vi.fn().mockResolvedValue(undefined),
    };

    audit = {
      record: vi.fn().mockResolvedValue(undefined),
      recordSafe: vi.fn().mockResolvedValue(undefined),
    };

    service = new CohortsService(
      repositories.get(Cohort),
      repositories.get(CohortMentee),
      repositories.get(Facility),
      repositories.get(User),
      repositories.get(CohortTransferRequest),
      dataSource,
      notificationsService,
      audit,
      progressService,
    );
  });

  describe('addMentee', () => {
    it('initializes progress for every module assigned to the cohort', async () => {
      manager.findOne
        .mockResolvedValueOnce(mentee)
        .mockResolvedValueOnce(cohort)
        .mockResolvedValueOnce(null);

      manager.save.mockResolvedValue({
        id: 'membership-1',
        cohortId: 'cohort-1',
        menteeId: 'mentee-1',
        status: CohortMembershipStatus.ACTIVE,
      });

      repositories.get(CohortModuleAssignment)
        .find.mockResolvedValue(assignments);

      const result = await service.addMentee(
        'cohort-1',
        { menteeId: 'mentee-1' } as any,
        'mentor-1',
      );

      expect(result.id).toBe('membership-1');

      expect(
        progressService.initializeMenteeAssignmentProgress,
      ).toHaveBeenCalledTimes(2);

      expect(
        progressService.initializeMenteeAssignmentProgress,
      ).toHaveBeenNthCalledWith(
        1,
        'mentee-1',
        'assignment-1',
        manager,
      );

      expect(
        progressService.initializeMenteeAssignmentProgress,
      ).toHaveBeenNthCalledWith(
        2,
        'mentee-1',
        'assignment-2',
        manager,
      );

      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    });

    it('does not notify a mentee when added to a draft cohort', async () => {
      const draftCohort = {
        ...cohort,
        status: CohortStatus.DRAFT,
      };

      manager.findOne
        .mockResolvedValueOnce(mentee)
        .mockResolvedValueOnce(draftCohort)
        .mockResolvedValueOnce(null);

      manager.save.mockResolvedValue({
        id: 'membership-draft-1',
        cohortId: 'cohort-1',
        menteeId: 'mentee-1',
        status: CohortMembershipStatus.ACTIVE,
      });

      repositories.get(CohortModuleAssignment)
        .find.mockResolvedValue(assignments);

      const result = await service.addMentee(
        'cohort-1',
        { menteeId: 'mentee-1' } as any,
        'mentor-1',
      );

      expect(result.id).toBe('membership-draft-1');

      expect(
        notificationsService.createNotification,
      ).not.toHaveBeenCalled();

      expect(
        progressService.initializeMenteeAssignmentProgress,
      ).toHaveBeenCalledTimes(2);
    });
  });

  describe('resumeMentee', () => {
    it('initializes missing progress for every cohort assignment when resuming', async () => {
      const pausedMembership = {
        id: 'membership-1',
        cohortId: 'cohort-1',
        menteeId: 'mentee-1',
        status: CohortMembershipStatus.PAUSED,
      };

      const resumedMembership = {
        ...pausedMembership,
        status: CohortMembershipStatus.ACTIVE,
      };

      manager.findOne.mockResolvedValue(pausedMembership);
      manager.save.mockResolvedValue(resumedMembership);

      repositories.get(CohortModuleAssignment)
        .find.mockResolvedValue(assignments);

      const result = await service.resumeMentee(
        'cohort-1',
        'mentee-1',
      );

      expect(result.status).toBe(CohortMembershipStatus.ACTIVE);

      expect(
        progressService.initializeMenteeAssignmentProgress,
      ).toHaveBeenCalledTimes(2);

      expect(
        progressService.initializeMenteeAssignmentProgress,
      ).toHaveBeenNthCalledWith(
        1,
        'mentee-1',
        'assignment-1',
        manager,
      );

      expect(
        progressService.initializeMenteeAssignmentProgress,
      ).toHaveBeenNthCalledWith(
        2,
        'mentee-1',
        'assignment-2',
        manager,
      );

      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    });

    it('does not initialize progress if the mentee has no paused membership', async () => {
      manager.findOne.mockResolvedValue(null);

      await expect(
        service.resumeMentee('cohort-1', 'mentee-1'),
      ).rejects.toThrow();

      expect(
        progressService.initializeMenteeAssignmentProgress,
      ).not.toHaveBeenCalled();
    });
  });

  describe('updateStatus notifications', () => {
    it('notifies active mentees when a draft cohort is activated', async () => {
      const draftCohort = {
        ...cohort,
        status: CohortStatus.DRAFT,
      };

      const activeMembership = {
        id: 'membership-1',
        cohortId: 'cohort-1',
        menteeId: 'mentee-1',
        status: CohortMembershipStatus.ACTIVE,
        mentee,
      };

      repositories.get(Cohort)
        .findOne.mockResolvedValue(draftCohort);

      repositories.get(CohortMentee)
        .find.mockResolvedValue([activeMembership]);

      const result = await service.updateStatus(
        'cohort-1',
        CohortStatus.ACTIVE,
        'admin-1',
      );

      expect(result.status).toBe(CohortStatus.ACTIVE);

      expect(
        notificationsService.createNotification,
      ).toHaveBeenCalledTimes(1);

      expect(
        notificationsService.createNotification,
      ).toHaveBeenCalledWith(
        {
          recipientId: 'mentee-1',
          type: 'MENTEE_ADDED_TO_COHORT',
          title: 'You have been added to a cohort',
          message:
            'Hello Test Mentee, you have been added to the cohort "Test cohort".',
          entityType: 'COHORT',
          entityId: 'cohort-1',
          actionUrl: '/emonc/mentee/cohorts',
        },
        {
          sendEmail: true,
          dedupeKey: 'cohort-mentee-added:membership-1',
        },
      );
    });

    it('does not fail activation when retrieving memberships for notifications fails', async () => {
      const draftCohort = {
        ...cohort,
        status: CohortStatus.DRAFT,
      };

      repositories.get(Cohort)
        .findOne.mockResolvedValue(draftCohort);

      repositories.get(CohortMentee)
        .find.mockRejectedValue(
          new Error('Notification retrieval failed'),
        );

      const result = await service.updateStatus(
        'cohort-1',
        CohortStatus.ACTIVE,
        'admin-1',
      );

      expect(result.status).toBe(CohortStatus.ACTIVE);
      expect(repositories.get(Cohort).save).toHaveBeenCalled();
    });

    it('does not fail activation when notification creation fails', async () => {
      const draftCohort = {
        ...cohort,
        status: CohortStatus.DRAFT,
      };

      const activeMembership = {
        id: 'membership-1',
        cohortId: 'cohort-1',
        menteeId: 'mentee-1',
        status: CohortMembershipStatus.ACTIVE,
        mentee,
      };

      repositories.get(Cohort)
        .findOne.mockResolvedValue(draftCohort);

      repositories.get(CohortMentee)
        .find.mockResolvedValue([activeMembership]);

      notificationsService.createNotification
        .mockRejectedValue(
          new Error('Notification delivery failed'),
        );

      const result = await service.updateStatus(
        'cohort-1',
        CohortStatus.ACTIVE,
        'admin-1',
      );

      expect(result.status).toBe(CohortStatus.ACTIVE);

      expect(
        notificationsService.createNotification,
      ).toHaveBeenCalledTimes(1);
    });
  });

  describe('reviewTransferRequest', () => {
    const currentCohort = {
      id: 'cohort-1',
      facilityId: 'facility-1',
      mentorId: 'mentor-1',
      facility: {
        subCounty: {
          countyId: 'county-1',
        },
      },
    };

    const destinationCohort = {
      id: 'cohort-2',
      facilityId: 'facility-1',
      mentorId: 'mentor-2',
      status: CohortStatus.ACTIVE,
      facility: {
        subCounty: {
          countyId: 'county-1',
        },
      },
    };

    const oldMembership = {
      id: 'membership-1',
      cohortId: 'cohort-1',
      menteeId: 'mentee-1',
      status: CohortMembershipStatus.ACTIVE,
    };

    const oldAssignments = [
      {
        id: 'old-assignment-1',
        cohortId: 'cohort-1',
        trainingModuleId: 'module-1',
      },
    ];

    const destinationAssignments = [
      {
        id: 'new-assignment-1',
        cohortId: 'cohort-2',
        trainingModuleId: 'module-1',
      },
      {
        id: 'new-assignment-2',
        cohortId: 'cohort-2',
        trainingModuleId: 'module-2',
      },
    ];

    // Return fresh mutable fixtures for every transfer test.
    const prepareTransfer = () => {
      const request = {
        id: 'transfer-1',
        currentCohortId: 'cohort-1',
        menteeId: 'mentee-1',
        status: 'PENDING',
      };

      const existingProgress = {
        id: 'progress-1',
        menteeId: 'mentee-1',
        assignmentId: 'old-assignment-1',
        progressPercentage: 65,
      };

      manager.findOne
        .mockResolvedValueOnce(request)
        .mockResolvedValueOnce(mentee)
        .mockResolvedValueOnce(currentCohort)
        .mockResolvedValueOnce(destinationCohort)
        .mockResolvedValueOnce(oldMembership)
        .mockResolvedValueOnce(null);

      repositories.get(CohortModuleAssignment)
        .find
        .mockResolvedValueOnce(oldAssignments)
        .mockResolvedValueOnce(destinationAssignments);

      repositories.get(Progress)
        .find.mockResolvedValue([existingProgress]);

      repositories.get(Progress)
        .findOne.mockResolvedValue(null);

      manager.save.mockImplementation(
        async (_entity: any, value: any) => value,
      );

      return {
        request,
        existingProgress,
      };
    };

    it('preserves existing progress and initializes additional destination modules', async () => {
      const { existingProgress } = prepareTransfer();

      const result = await service.reviewTransferRequest(
        'transfer-1',
        'reviewer-1',
        {
          status: 'APPROVED',
          approvedCohortId: 'cohort-2',
          reviewComments: 'Transfer approved',
        } as any,
      );

      expect(result.status).toBe('APPROVED');

      expect(existingProgress.assignmentId).toBe(
        'new-assignment-1',
      );

      expect(manager.save).toHaveBeenCalledWith(
        Progress,
        existingProgress,
      );

      expect(
        progressService.initializeMenteeAssignmentProgress,
      ).toHaveBeenCalledTimes(2);

      expect(
        progressService.initializeMenteeAssignmentProgress,
      ).toHaveBeenNthCalledWith(
        1,
        'mentee-1',
        'new-assignment-1',
        manager,
      );

      expect(
        progressService.initializeMenteeAssignmentProgress,
      ).toHaveBeenNthCalledWith(
        2,
        'mentee-1',
        'new-assignment-2',
        manager,
      );
    });

    it('rejects transfer when the destination already has conflicting progress', async () => {
      prepareTransfer();

      repositories.get(Progress)
        .findOne.mockResolvedValue({
          id: 'different-progress-id',
          menteeId: 'mentee-1',
          assignmentId: 'new-assignment-1',
        });

      await expect(
        service.reviewTransferRequest(
          'transfer-1',
          'reviewer-1',
          {
            status: 'APPROVED',
            approvedCohortId: 'cohort-2',
          } as any,
        ),
      ).rejects.toThrow(
        'The destination cohort already has a separate progress record',
      );

      expect(
        progressService.initializeMenteeAssignmentProgress,
      ).not.toHaveBeenCalled();
    });
  });
});
