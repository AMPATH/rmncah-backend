
import { DataSource, EntityManager, Repository } from 'typeorm';
import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProgressService } from './progress.service.js';
import { Progress } from './entities/progress.entity.js';
import { SectionProgress } from './entities/section-progress.entity.js';
import { LearningMaterialProgress } from './entities/learning-material-progress.entity.js';

import { CohortModuleAssignment } from '../cohorts/cohort-module-assignments/entities/cohort-module-assignment.entity.js';
import { CohortMentee } from '../cohorts/entities/cohort-mentee.entity.js';

import { ModuleSection } from '../modules/module-sections/entities/module-section.entity.js';
import { LearningMaterial } from '../modules/learning-materials/entities/learning-material.entity.js';

import { CohortMembershipStatus } from '../cohorts/enum/cohorts.enum.js';
import { AccountStatus } from '../../shared/users/enum/users.enum.js';

import { ProgressStatus } from './enums/progress-status.enum.js';
import { SectionProgressStatus } from './enums/section-progress-status.enum.js';
import { LearningMaterialProgressStatus } from './enums/learning-progress-status.enum.js';

import { AuditService } from '../../shared/audit/audit.service.js';

describe('ProgressService - progress initialization', () => {
  let service: ProgressService;
  let manager: EntityManager;
  let repositories: Map<unknown, any>;
  let insertedProgress: any;

  const assignment = {
    id: 'assignment-1',
    cohortId: 'cohort-1',
    trainingModuleId: 'module-1',
  };

  const membership = {
    cohortId: 'cohort-1',
    menteeId: 'mentee-1',
    status: CohortMembershipStatus.ACTIVE,
    mentee: {
      id: 'mentee-1',
      status: AccountStatus.ACTIVE,
      deletedAt: null,
    },
  };

  const sections = [
    { id: 'section-1' },
    { id: 'section-2' },
  ];

  const materials = [
    { id: 'material-1', durationSeconds: 300 },
    { id: 'material-2', durationSeconds: 600 },
  ];

  const existingProgress = {
    id: 'progress-1',
    menteeId: 'mentee-1',
    assignmentId: 'assignment-1',
    progressPercentage: 50,
    status: ProgressStatus.IN_PROGRESS,
    startedAt: new Date('2026-01-01'),
    completedAt: null,
  };

  beforeEach(() => {
    repositories = new Map();
    insertedProgress = null;

    const createRepository = () => ({
      findOne: vi.fn(),
      find: vi.fn(),
      create: vi.fn((value: any) => value),
      save: vi.fn(async (value: any) => ({
        ...value,
        id: value.id ?? 'generated-progress-id',
      })),
    });

    const entities = [
      CohortModuleAssignment,
      CohortMentee,
      ModuleSection,
      LearningMaterial,
      Progress,
      SectionProgress,
      LearningMaterialProgress,
    ];

    for (const entity of entities) {
      repositories.set(entity, createRepository());
    }

    const progressRepository = repositories.get(Progress);

    // Simulate the TypeORM insert query builder.
    const insertState: { values: any } = {
      values: null,
    };

    const insertBuilder = {
      insert: vi.fn(() => insertBuilder),

      into: vi.fn(() => insertBuilder),

      values: vi.fn((values: any) => {
        insertState.values = values;
        return insertBuilder;
      }),

      orIgnore: vi.fn(() => insertBuilder),

      execute: vi.fn(async () => {
        if (!insertedProgress) {
          insertedProgress = {
            id: 'generated-progress-id',
            ...insertState.values,
          };
        }

        return {
          identifiers: [{ id: insertedProgress.id }],
          generatedMaps: [],
          raw: [],
        };
      }),
    };

    progressRepository.createQueryBuilder = vi.fn(
      () => insertBuilder,
    );

    // The first parent lookup returns the inserted record.
    progressRepository.findOne.mockImplementation(async () => {
      return insertedProgress;
    });

    manager = {
      getRepository: vi.fn((entity) => repositories.get(entity)),
    } as unknown as EntityManager;

    const dataSource = {} as DataSource;
    const injectedProgressRepository = {} as Repository<Progress>;
    const audit = {} as AuditService;

    service = new ProgressService(
      dataSource,
      injectedProgressRepository,
      audit,
    );

    repositories.get(CohortModuleAssignment)
      .findOne.mockResolvedValue(assignment);

    repositories.get(CohortMentee)
      .findOne.mockResolvedValue(membership);

    repositories.get(ModuleSection)
      .find.mockResolvedValue(sections);

    repositories.get(LearningMaterial)
      .find.mockResolvedValue(materials);

    repositories.get(SectionProgress)
      .find.mockResolvedValue([]);

    repositories.get(LearningMaterialProgress)
      .find.mockResolvedValue([]);
  });

  it('creates parent progress and all missing section and material records', async () => {
    const result =
      await service.initializeMenteeAssignmentProgress(
        'mentee-1',
        'assignment-1',
        manager,
      );

    expect(result.menteeId).toBe('mentee-1');
    expect(result.assignmentId).toBe('assignment-1');
    expect(result.status).toBe(ProgressStatus.NOT_STARTED);

    expect(
      repositories.get(Progress).createQueryBuilder,
    ).toHaveBeenCalledTimes(1);

    expect(
      repositories.get(Progress).save,
    ).not.toHaveBeenCalled();

    expect(
      repositories.get(SectionProgress).save,
    ).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          moduleSectionId: 'section-1',
          status: SectionProgressStatus.NOT_STARTED,
        }),
        expect.objectContaining({
          moduleSectionId: 'section-2',
          status: SectionProgressStatus.NOT_STARTED,
        }),
      ]),
    );

    expect(
      repositories.get(LearningMaterialProgress).save,
    ).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          learningMaterialId: 'material-1',
          durationSeconds: 300,
          status: LearningMaterialProgressStatus.NOT_STARTED,
        }),
        expect.objectContaining({
          learningMaterialId: 'material-2',
          durationSeconds: 600,
          status: LearningMaterialProgressStatus.NOT_STARTED,
        }),
      ]),
    );
  });

  it('preserves existing parent progress and creates only missing child records', async () => {
    repositories.get(Progress)
      .findOne.mockResolvedValue(existingProgress);

    repositories.get(SectionProgress)
      .find.mockResolvedValue([
        {
          id: 'section-progress-1',
          progressId: 'progress-1',
          moduleSectionId: 'section-1',
          status: SectionProgressStatus.COMPLETED,
        },
      ]);

    repositories.get(LearningMaterialProgress)
      .find.mockResolvedValue([
        {
          id: 'material-progress-1',
          progressId: 'progress-1',
          learningMaterialId: 'material-1',
          watchedPercentage: 90,
          lastPositionSeconds: 270,
          status: LearningMaterialProgressStatus.COMPLETED,
        },
      ]);

    const result =
      await service.initializeMenteeAssignmentProgress(
        'mentee-1',
        'assignment-1',
        manager,
      );

    expect(result).toBe(existingProgress);

    expect(
      repositories.get(Progress).save,
    ).not.toHaveBeenCalled();

    expect(
      repositories.get(Progress).createQueryBuilder,
    ).toHaveBeenCalledTimes(1);

    expect(
      repositories.get(SectionProgress).save,
    ).toHaveBeenCalledWith([
      expect.objectContaining({
        moduleSectionId: 'section-2',
        status: SectionProgressStatus.NOT_STARTED,
      }),
    ]);

    expect(
      repositories.get(LearningMaterialProgress).save,
    ).toHaveBeenCalledWith([
      expect.objectContaining({
        learningMaterialId: 'material-2',
        status: LearningMaterialProgressStatus.NOT_STARTED,
      }),
    ]);
  });

  it('does not recreate existing progress or child records', async () => {
    repositories.get(Progress)
      .findOne.mockResolvedValue(existingProgress);

    repositories.get(SectionProgress)
      .find.mockResolvedValue([
        { moduleSectionId: 'section-1' },
        { moduleSectionId: 'section-2' },
      ]);

    repositories.get(LearningMaterialProgress)
      .find.mockResolvedValue([
        { learningMaterialId: 'material-1' },
        { learningMaterialId: 'material-2' },
      ]);

    const result =
      await service.initializeMenteeAssignmentProgress(
        'mentee-1',
        'assignment-1',
        manager,
      );

    expect(result).toBe(existingProgress);

    expect(
      repositories.get(Progress).save,
    ).not.toHaveBeenCalled();

    expect(
      repositories.get(Progress).createQueryBuilder,
    ).toHaveBeenCalledTimes(1);

    expect(
      repositories.get(SectionProgress).save,
    ).not.toHaveBeenCalled();

    expect(
      repositories.get(LearningMaterialProgress).save,
    ).not.toHaveBeenCalled();
  });

  it('rejects initialization when the mentee is not an active cohort member', async () => {
    repositories.get(CohortMentee)
      .findOne.mockResolvedValue(null);

    await expect(
      service.initializeMenteeAssignmentProgress(
        'mentee-1',
        'assignment-1',
        manager,
      ),
    ).rejects.toThrow(BadRequestException);

    expect(
      repositories.get(Progress).createQueryBuilder,
    ).not.toHaveBeenCalled();
  });

  it('rejects initialization when the mentee account is inactive', async () => {
    repositories.get(CohortMentee)
      .findOne.mockResolvedValue({
        ...membership,
        mentee: {
          ...membership.mentee,
          status: AccountStatus.INACTIVE,
        },
      });

    await expect(
      service.initializeMenteeAssignmentProgress(
        'mentee-1',
        'assignment-1',
        manager,
      ),
    ).rejects.toThrow(BadRequestException);

    expect(
      repositories.get(Progress).createQueryBuilder,
    ).not.toHaveBeenCalled();
  });
});
