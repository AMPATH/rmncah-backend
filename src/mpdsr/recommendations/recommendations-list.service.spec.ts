import 'reflect-metadata';

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { RecommendationAssignmentStatus } from '../recommendation-assignments/enums/recommendation-assignment.enum.js';

import { ListRecommendationsQueryDto } from './dto/list-recommendations-query.dto.js';
import { RecommendationsListService } from './recommendations-list.service.js';

function createQueryBuilder(overrides: Record<string, unknown> = {}) {
  const qb: Record<string, any> = {};

  const chainMethods = [
    'innerJoinAndSelect',
    'leftJoinAndSelect',
    'leftJoinAndMapOne',
    'leftJoin',
    'innerJoin',
    'select',
    'where',
    'andWhere',
    'orWhere',
    'orderBy',
    'addOrderBy',
    'skip',
    'take',
    'setParameter',
    'setParameters',
  ];

  for (const method of chainMethods) {
    qb[method] = vi.fn().mockReturnValue(qb);
  }

  qb.getManyAndCount = vi.fn().mockResolvedValue([[], 0]);
  qb.getMany = vi.fn().mockResolvedValue([]);
  qb.getCount = vi.fn().mockResolvedValue(0);
  qb.getQuery = vi.fn().mockReturnValue('(SELECT id FROM facilities)');
  qb.getParameters = vi.fn().mockReturnValue({});

  Object.assign(qb, overrides);
  return qb;
}

function createService(options?: {
  assignmentQueryBuilder?: ReturnType<typeof createQueryBuilder>;
  roleQueryBuilder?: ReturnType<typeof createQueryBuilder>;
}) {
  const assignmentQueryBuilder =
    options?.assignmentQueryBuilder ?? createQueryBuilder();

  const roleQueryBuilder =
    options?.roleQueryBuilder ?? createQueryBuilder();

  const assignmentRepository = {
    createQueryBuilder: vi.fn().mockReturnValue(assignmentQueryBuilder),
    find: vi.fn().mockResolvedValue([]),
  };

  const roleRepository = {
    createQueryBuilder: vi.fn().mockReturnValue(roleQueryBuilder),
  };

  const dataSource = {
    getRepository: vi.fn().mockReturnValue(roleRepository),
  };

  const reportScopeService = {
    getActiveAssignment: vi.fn(),
    applyAssignmentScope: vi.fn(),
  };

  const service = new RecommendationsListService(
    assignmentRepository as any,
    dataSource as any,
    reportScopeService as any,
  );

  return {
    service,
    assignmentRepository,
    assignmentQueryBuilder,
    dataSource,
    roleQueryBuilder,
    reportScopeService,
  };
}

describe('RecommendationsListService', () => {
  describe('list', () => {
    it('returns a paginated recommendation list and maps its current assignment', async () => {
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 7);

      const createdAt = new Date('2026-12-01T10:00:00.000Z');

      const recommendationRow = {
        id: 'assignment-1',
        status: RecommendationAssignmentStatus.ACTIVE,
        targetLevel: 'FACILITY',
        responsibleUser: null,
        dueDate: dueDate.toISOString().slice(0, 10),
        previousAssignment: null,
        latestSubmission: null,
        latestEscalation: null,
        recommendation: {
          id: 'recommendation-1',
          recommendation: 'Improve emergency referral readiness',
          createdAt,
          case: {
            caseNumber: 'MPDSR-TEST-2026-000001',
            caseType: 'MATERNAL',
          },
          caseContributingFactor: {
            contributingFactor: {
              name: 'Referral delay',
            },
          },
        },
      };

      const assignmentQueryBuilder = createQueryBuilder({
        getManyAndCount: vi
          .fn()
          .mockResolvedValue([[recommendationRow], 1]),
      });

      const {
        service,
        assignmentQueryBuilder: usedQueryBuilder,
      } = createService({ assignmentQueryBuilder });

      const result = await service.list(
        { page: 1, limit: 20 } as ListRecommendationsQueryDto,
        'user-1',
      );

      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
      expect(result.items).toHaveLength(1);

      expect(result.items[0]).toMatchObject({
        recommendationId: 'recommendation-1',
        recommendation: 'Improve emergency referral readiness',
        caseNumber: 'MPDSR-TEST-2026-000001',
        contributingFactor: 'Referral delay',
        completionStatus: 'NOT_SUBMITTED',
        currentAssignment: {
          id: 'assignment-1',
          status: RecommendationAssignmentStatus.ACTIVE,
          targetLevel: 'FACILITY',
          isOverdue: false,
        },
        previousAssignment: null,
        escalation: {
          isEscalated: false,
          status: null,
          type: null,
        },
      });

      expect(usedQueryBuilder.getManyAndCount).toHaveBeenCalledOnce();
      expect(usedQueryBuilder.orderBy).toHaveBeenCalledOnce();
      expect(usedQueryBuilder.skip).toHaveBeenCalledWith(0);
      expect(usedQueryBuilder.take).toHaveBeenCalledWith(20);
    });

    it('applies the requested assignment-status filter', async () => {
      const assignmentQueryBuilder = createQueryBuilder();
      const { service } = createService({ assignmentQueryBuilder });

      await service.list(
        {
          page: 1,
          limit: 10,
          assignmentStatus: RecommendationAssignmentStatus.ACTIVE,
        } as ListRecommendationsQueryDto,
        'user-1',
      );

      expect(assignmentQueryBuilder.andWhere).toHaveBeenCalledWith(
        'a.status = :assignmentStatus',
        { assignmentStatus: RecommendationAssignmentStatus.ACTIVE },
      );
    });

    it('includes recommendations previously assigned to the authenticated user', async () => {
      const assignmentQueryBuilder = createQueryBuilder();
      const { service } = createService({ assignmentQueryBuilder });

      await service.list(
        { page: 1, limit: 20 } as ListRecommendationsQueryDto,
        'user-1',
      );

      const visibilityBrackets = assignmentQueryBuilder.andWhere.mock.calls
        .map((call: unknown[]) => call[0] as any)
        .find((condition: any) => typeof condition?.whereFactory === 'function');

      expect(visibilityBrackets).toBeDefined();

      const nestedVisibility = {
        where: vi.fn().mockReturnThis(),
        orWhere: vi.fn().mockReturnThis(),
      };

      visibilityBrackets.whereFactory(nestedVisibility);

      expect(nestedVisibility.where).toHaveBeenCalledWith(
        'a.responsibleUserId = :viewerId',
        { viewerId: 'user-1' },
      );

      expect(nestedVisibility.orWhere).toHaveBeenCalledOnce();

      const [historicalSql, historicalParameters] =
        nestedVisibility.orWhere.mock.calls[0];

      expect(historicalSql).toContain(
        'FROM caseRecommendationAssignments historicalAssignment',
      );
      expect(historicalSql).toContain(
        'historicalAssignment.recommendationId = r.id',
      );
      expect(historicalSql).toContain(
        'historicalAssignment.responsibleUserId = :viewerId',
      );
      expect(historicalParameters).toEqual({ viewerId: 'user-1' });
    });
  });

  describe('listEscalatedToMe', () => {
    it('rejects a user without an active PCN Coordinator role assignment', async () => {
      const roleQueryBuilder = createQueryBuilder({
        getMany: vi.fn().mockResolvedValue([]),
      });

      const { service, assignmentRepository } = createService({
        roleQueryBuilder,
      });

      await expect(
        service.listEscalatedToMe(
          {} as ListRecommendationsQueryDto,
          'pcn-user-1',
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(roleQueryBuilder.getMany).toHaveBeenCalledOnce();
      expect(assignmentRepository.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('requires the active PCN Coordinator role and active user conditions', async () => {
      const roleQueryBuilder = createQueryBuilder({
        getMany: vi.fn().mockResolvedValue([]),
      });

      const { service } = createService({ roleQueryBuilder });

      await expect(
        service.listEscalatedToMe(
          {} as ListRecommendationsQueryDto,
          'pcn-user-1',
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      const whereCalls = roleQueryBuilder.where.mock.calls;
      const andWhereCalls = roleQueryBuilder.andWhere.mock.calls;

      expect(whereCalls).toContainEqual([
        'ura.userId = :userId',
        { userId: 'pcn-user-1' },
      ]);
      expect(andWhereCalls).toContainEqual([
        'role.code = :roleCode',
        { roleCode: 'PCN_COORDINATOR' },
      ]);
      expect(andWhereCalls).toContainEqual([
        'role.isActive = :roleActive',
        { roleActive: true },
      ]);
      expect(andWhereCalls).toContainEqual(['u.deletedAt IS NULL']);
      expect(andWhereCalls).toContainEqual(['ura.revokedAt IS NULL']);
    });

    it('limits escalated recommendations to this user and their active PCN role assignments, including resolved escalations', async () => {
      const roleQueryBuilder = createQueryBuilder({
        getMany: vi.fn().mockResolvedValue([
          { id: 'pcn-role-assignment-1' },
          { id: 'pcn-role-assignment-2' },
        ]),
      });

      const assignmentQueryBuilder = createQueryBuilder();
      const { service } = createService({
        roleQueryBuilder,
        assignmentQueryBuilder,
      });

      await service.listEscalatedToMe(
        { page: 1, limit: 20 } as ListRecommendationsQueryDto,
        'pcn-user-1',
      );

      const visibilityBrackets = assignmentQueryBuilder.andWhere.mock.calls
        .map((call: unknown[]) => call[0] as any)
        .find((condition: any) => typeof condition?.whereFactory === 'function');

      expect(visibilityBrackets).toBeDefined();

      const nestedVisibility = {
        where: vi.fn().mockReturnThis(),
        orWhere: vi.fn().mockReturnThis(),
      };

      visibilityBrackets.whereFactory(nestedVisibility);

      expect(nestedVisibility.where).toHaveBeenCalledWith('1 = 0');
      expect(nestedVisibility.orWhere).toHaveBeenCalledOnce();

      const [pcnSql, pcnParameters] =
        nestedVisibility.orWhere.mock.calls[0];

      expect(pcnSql).toContain(
        'pcnEsc.assignedCoordinatorUserId = :pcnViewerId',
      );
      expect(pcnSql).toContain(
        'pcnEsc.coordinatorRoleAssignmentId IN (:...pcnRoleAssignmentIds)',
      );
      expect(pcnSql).toContain(
        'pcnAssignment.recommendationId = r.id',
      );

      // No status restriction: OPEN, RESOLVED and CANCELLED records remain visible.
      expect(pcnSql).not.toContain('pcnEsc.status');

      expect(pcnParameters).toEqual({
        pcnViewerId: 'pcn-user-1',
        pcnRoleAssignmentIds: [
          'pcn-role-assignment-1',
          'pcn-role-assignment-2',
        ],
      });
    });
  });

  describe('getHistory', () => {
    it('does not query PCN roles or add PCN visibility when an organization assignment is supplied', async () => {
      const roleQueryBuilder = createQueryBuilder();
      const assignmentQueryBuilder = createQueryBuilder({
        getCount: vi.fn().mockResolvedValue(0),
      });

      const {
        service,
        roleQueryBuilder: usedRoleQueryBuilder,
        reportScopeService,
      } = createService({ roleQueryBuilder, assignmentQueryBuilder });

      reportScopeService.getActiveAssignment.mockResolvedValue({
        id: 'org-assignment-1',
      });

      await expect(
        service.getHistory(
          'recommendation-1',
          'user-1',
          'org-assignment-1',
        ),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(usedRoleQueryBuilder.getMany).not.toHaveBeenCalled();
      expect(reportScopeService.getActiveAssignment).toHaveBeenCalledWith(
        'user-1',
        'org-assignment-1',
      );
      expect(reportScopeService.applyAssignmentScope).toHaveBeenCalled();

      // Execute the TypeORM Brackets callback to inspect its actual conditions.
      const visibilityBrackets = assignmentQueryBuilder.andWhere.mock.calls
        .map((call: unknown[]) => call[0] as any)
        .find((condition: any) => typeof condition?.whereFactory === 'function');

      expect(visibilityBrackets).toBeDefined();

      const nestedVisibility = {
        where: vi.fn().mockReturnThis(),
        orWhere: vi.fn().mockReturnThis(),
      };

      visibilityBrackets.whereFactory(nestedVisibility);

      expect(nestedVisibility.where).toHaveBeenCalledWith(
        'a.responsibleUserId = :viewerId',
        { viewerId: 'user-1' },
      );

      expect(nestedVisibility.orWhere).toHaveBeenCalledTimes(2);

      const [historicalCondition] =
        nestedVisibility.orWhere.mock.calls[0];

      expect(historicalCondition).toContain(
        'FROM caseRecommendationAssignments historicalAssignment',
      );
      expect(historicalCondition).toContain(
        'historicalAssignment.responsibleUserId = :viewerId',
      );

      const [scopeCondition] =
        nestedVisibility.orWhere.mock.calls[1];

      expect(scopeCondition).toContain('r.caseId IN');
      expect(scopeCondition).not.toContain('recommendationEscalations');
    });

    it('returns not found when the recommendation is outside the user visibility scope', async () => {
      const roleQueryBuilder = createQueryBuilder({
        getMany: vi.fn().mockResolvedValue([]),
      });

      const assignmentQueryBuilder = createQueryBuilder({
        getCount: vi.fn().mockResolvedValue(0),
      });

      const { service, assignmentRepository } = createService({
        roleQueryBuilder,
        assignmentQueryBuilder,
      });

      await expect(
        service.getHistory(
          'recommendation-outside-scope',
          'user-1',
        ),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(assignmentQueryBuilder.getCount).toHaveBeenCalledOnce();
      expect(assignmentRepository.find).not.toHaveBeenCalled();
    });
  });
});
