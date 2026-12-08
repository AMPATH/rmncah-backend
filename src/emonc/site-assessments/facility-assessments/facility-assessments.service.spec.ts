import { ForbiddenException } from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';
import type { AuditService } from '../../../shared/audit/audit.service.js';

import { FacilityAssessmentsService } from './facility-assessments.service.js';
import { FacilityAssessment } from './entities/facility-assessment.entity/facility-assessment.entity.js';
import { Facility } from '../../../facilities/entities/facility.entity.js';
import { AssessmentTemplate } from '../templates/entities/assessment-template.entity.js';
import { ScoringService } from '../scoring/scoring.service.js';

describe('FacilityAssessmentsService authorization', () => {
  const queryBuilder = {
    innerJoin: vi.fn(),
    where: vi.fn(),
    andWhere: vi.fn(),
    getOne: vi.fn(),
  };

  const manager = {
    getRepository: vi.fn(),
  };

  const dataSource = {
    manager,
  };

  let service: FacilityAssessmentsService;

  beforeEach(() => {
    vi.clearAllMocks();

    queryBuilder.innerJoin.mockReturnValue(queryBuilder);
    queryBuilder.where.mockReturnValue(queryBuilder);
    queryBuilder.andWhere.mockReturnValue(queryBuilder);

    manager.getRepository.mockReturnValue({
      createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
    });

    service = new FacilityAssessmentsService(
      {} as Repository<FacilityAssessment>,
      {} as Repository<Facility>,
      {} as Repository<AssessmentTemplate>,
      {} as ScoringService,
      dataSource as unknown as DataSource,
      { record: vi.fn(), recordSafe: vi.fn() } as unknown as AuditService,
    );
  });

  it('allows access when an active EmONC Mentor assignment matches the facility', async () => {
    queryBuilder.getOne.mockResolvedValue({ id: 'role-assignment-1' });

    await expect(
      service.assertMentorFacilityAccess(
        'user-1',
        'organization-assignment-1',
        'facility-1',
      ),
    ).resolves.toBeUndefined();

    expect(queryBuilder.where).toHaveBeenCalledWith(
      'roleAssignment.userId = :userId',
      { userId: 'user-1' },
    );

    const conditions = queryBuilder.andWhere.mock.calls;

    expect(conditions).toContainEqual([
      'actorUser.status = :accountStatus',
      { accountStatus: 'ACTIVE' },
    ]);
    expect(conditions).toContainEqual([
      'role.code = :roleCode',
      { roleCode: 'MENTOR' },
    ]);
    expect(conditions).toContainEqual([
      'role.module = :module',
      { module: 'EMONC' },
    ]);
    expect(conditions).toContainEqual([
      'role.isActive = :roleActive',
      { roleActive: true },
    ]);
    expect(conditions).toContainEqual([
      'roleAssignment.organizationAssignmentId = :assignmentId',
      { assignmentId: 'organization-assignment-1' },
    ]);
    expect(conditions).toContainEqual([
      'roleAssignment.revokedAt IS NULL',
    ]);
    expect(conditions).toContainEqual([
      '(roleAssignment.expiresAt IS NULL OR roleAssignment.expiresAt > :now)',
      expect.objectContaining({ now: expect.any(Date) }),
    ]);
    expect(conditions).toContainEqual([
      'organizationAssignment.userId = :userId',
      { userId: 'user-1' },
    ]);
    expect(conditions).toContainEqual([
      'organizationAssignment.level = :level',
      { level: 'FACILITY' },
    ]);
    expect(conditions).toContainEqual([
      'organizationAssignment.facilityId = :facilityId',
      { facilityId: 'facility-1' },
    ]);
    expect(conditions).toContainEqual([
      'organizationAssignment.endDate IS NULL',
    ]);
    expect(conditions).toContainEqual([
      'organizationAssignment.startDate <= :now',
      expect.objectContaining({ now: expect.any(Date) }),
    ]);
  });

  it('rejects access when no matching active Mentor assignment exists', async () => {
    queryBuilder.getOne.mockResolvedValue(null);

    await expect(
      service.assertMentorFacilityAccess(
        'user-1',
        'organization-assignment-2',
        'facility-1',
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects requests with missing identity or assignment details before querying', async () => {
    await expect(
      service.assertMentorFacilityAccess(
        'user-1',
        '',
        'facility-1',
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(manager.getRepository).not.toHaveBeenCalled();
  });
});
