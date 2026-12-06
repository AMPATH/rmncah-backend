import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, Repository, SelectQueryBuilder } from 'typeorm';

import { Facility } from '../../facilities/entities/facility.entity.js';
import { AccountStatus } from '../../shared/users/enum/users.enum.js';
import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { Case } from '../cases/entities/case.entity.js';
import { CaseRecommendationAssignment } from '../recommendation-assignments/entities/case-recommendation-assignment.entity.js';
import { RecommendationAssignmentStatus } from '../recommendation-assignments/enums/recommendation-assignment.enum.js';
import { RecommendationCompletionSubmission } from '../recommendation-activities/entities/recommendation-completion-submission.entity.js';
import { RecommendationCompletionStatus } from '../recommendation-activities/enums/recommendation-completion-status.enum.js';
import { RecommendationEscalation } from '../recommendation-escalations/entities/recommendation-escalation.entity.js';
import {
  RecommendationEscalationStatus,
  RecommendationEscalationType,
} from '../recommendation-escalations/enums/recommendation-escalation.enum.js';
import { ReportScopeService } from '../reports/services/report-scope.service.js';

import {
  ListRecommendationsQueryDto,
  RecommendationCompletionFilter,
  RecommendationSortBy,
  SortOrder,
} from './dto/list-recommendations-query.dto.js';
import {
  RecommendationEscalationInfoDto,
  RecommendationHistoryItemDto,
  RecommendationListItemDto,
  RecommendationListResponseDto,
  RecommendationPersonDto,
} from './dto/responses/recommendation-list-response.dto.js';

type AssignmentRow = CaseRecommendationAssignment & {
  latestEscalation?: RecommendationEscalation | null;
  latestSubmission?: RecommendationCompletionSubmission | null;
};

const OPEN_ASSIGNMENT_STATUSES = [
  RecommendationAssignmentStatus.PENDING_ACCEPTANCE,
  RecommendationAssignmentStatus.ACTIVE,
  RecommendationAssignmentStatus.ESCALATED,
];

const ESCALATION_LABELS: Record<RecommendationEscalationType, string> = {
  [RecommendationEscalationType.UNACCEPTED]:
    'Not accepted within the allowed time',
  [RecommendationEscalationType.OVERDUE]: 'Implementation overdue',
  [RecommendationEscalationType.DECLINED]: 'Declined by the assignee',
};

function person(user: any): RecommendationPersonDto | null {
  if (!user) return null;
  return {
    id: user.id,
    name: `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim(),
  };
}

function completionLabel(
  status?: RecommendationCompletionStatus | null,
): RecommendationCompletionFilter {
  switch (status) {
    case RecommendationCompletionStatus.PENDING:
      return RecommendationCompletionFilter.PENDING_VERIFICATION;
    case RecommendationCompletionStatus.RETURNED:
      return RecommendationCompletionFilter.RETURNED;
    case RecommendationCompletionStatus.VERIFIED:
      return RecommendationCompletionFilter.VERIFIED;
    default:
      return RecommendationCompletionFilter.NOT_SUBMITTED;
  }
}

function isOverdue(
  dueDate: string,
  status: RecommendationAssignmentStatus,
  completion: RecommendationCompletionFilter,
): boolean {
  return (
    OPEN_ASSIGNMENT_STATUSES.includes(status) &&
    completion !== RecommendationCompletionFilter.VERIFIED &&
    dueDate < new Date().toISOString().slice(0, 10)
  );
}

function escalationInfo(
  escalation: RecommendationEscalation | null | undefined,
  previousUser: any,
  currentUser: any,
): RecommendationEscalationInfoDto {
  const active = escalation?.status === RecommendationEscalationStatus.OPEN;
  const label = escalation?.type ? ESCALATION_LABELS[escalation.type] : null;

  return {
    isEscalated: !!escalation,
    status: escalation?.status ?? null,
    type: escalation?.type ?? null,
    escalatedFrom: escalation ? person(previousUser) : null,
    escalatedTo: escalation
      ? (person(escalation.assignedCoordinator) ?? person(currentUser))
      : null,
    reason: label,
    escalatedAt: escalation?.escalatedAt ?? null,
    resolvedAt: escalation?.resolvedAt ?? null,
    resolvedBy: person(escalation?.resolver),
    resolutionReason: escalation?.resolutionReason ?? null,
  };
}

@Injectable()
export class RecommendationsListService {
  constructor(
    @InjectRepository(CaseRecommendationAssignment)
    private readonly assignmentRepository: Repository<CaseRecommendationAssignment>,
    private readonly dataSource: DataSource,
    private readonly reportScopeService: ReportScopeService,
  ) {}

  async list(
    query: ListRecommendationsQueryDto,
    userId: string,
    organizationAssignmentId?: string,
  ): Promise<RecommendationListResponseDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const qb = await this.buildVisibleQuery(userId, organizationAssignmentId);

    this.applyFilters(qb, query);
    qb.orderBy(
      query.sortBy === RecommendationSortBy.CREATED_AT
        ? 'r.createdAt'
        : 'a.dueDate',
      query.order ?? SortOrder.ASC,
    )
      .addOrderBy('a.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit);

    const [rows, total] = await qb.getManyAndCount();
    return {
      items: (rows as AssignmentRow[]).map((row) => this.toItem(row)),
      total,
      page,
      limit,
    };
  }

  /**
   * PCN users have no organization assignment. This route validates their
   * active PCN_COORDINATOR role assignment and returns records with an
   * escalation addressed to that user, including resolved and cancelled ones.
   */
  async listEscalatedToMe(
    query: ListRecommendationsQueryDto,
    userId: string,
  ): Promise<RecommendationListResponseDto> {
    const now = new Date();
    const roleAssignments = await this.dataSource
      .getRepository(UserRoleAssignment)
      .createQueryBuilder('ura')
      .innerJoin('ura.user', 'u')
      .innerJoin('ura.role', 'role')
      .where('ura.userId = :userId', { userId })
      .andWhere('role.code = :roleCode', { roleCode: 'PCN_COORDINATOR' })
      .andWhere('role.isActive = :roleActive', { roleActive: true })
      .andWhere('u.status = :activeStatus', {
        activeStatus: AccountStatus.ACTIVE,
      })
      .andWhere('u.deletedAt IS NULL')
      .andWhere('ura.revokedAt IS NULL')
      .andWhere('(ura.expiresAt IS NULL OR ura.expiresAt > :now)', { now })
      .getMany();

    if (!roleAssignments.length) {
      throw new ForbiddenException(
        'An active PCN Coordinator role is required.',
      );
    }

    const roleAssignmentIds = roleAssignments.map((item) => item.id);
    const qb = await this.buildVisibleQuery(
      userId,
      undefined,
      roleAssignmentIds,
      true,
    );

    this.applyFilters(qb, query);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    qb.orderBy(
      query.sortBy === RecommendationSortBy.CREATED_AT
        ? 'r.createdAt'
        : 'a.dueDate',
      query.order ?? SortOrder.ASC,
    )
      .addOrderBy('a.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit);

    const [rows, total] = await qb.getManyAndCount();
    return {
      items: (rows as AssignmentRow[]).map((row) => this.toItem(row)),
      total,
      page,
      limit,
    };
  }

  /** Active PCN Coordinator role-assignment IDs for this user. */
  private async findActivePcnRoleAssignmentIds(
    userId: string,
  ): Promise<string[]> {
    const now = new Date();
    const rows = await this.dataSource
      .getRepository(UserRoleAssignment)
      .createQueryBuilder('ura')
      .innerJoin('ura.user', 'u')
      .innerJoin('ura.role', 'role')
      .where('ura.userId = :userId', { userId })
      .andWhere('role.code = :roleCode', { roleCode: 'PCN_COORDINATOR' })
      .andWhere('role.isActive = :roleActive', { roleActive: true })
      .andWhere('u.status = :activeStatus', {
        activeStatus: AccountStatus.ACTIVE,
      })
      .andWhere('u.deletedAt IS NULL')
      .andWhere('ura.revokedAt IS NULL')
      .andWhere('(ura.expiresAt IS NULL OR ura.expiresAt > :now)', { now })
      .getMany();

    return rows.map((item) => item.id);
  }

  async getHistory(
    recommendationId: string,
    userId: string,
    organizationAssignmentId?: string,
  ): Promise<RecommendationHistoryItemDto[]> {
    // Keep organization-scoped access and PCN escalation access separate.
    // Without an organization assignment, history must be PCN-only.
    const pcnOnly = !organizationAssignmentId;
    const pcnRoleAssignmentIds = pcnOnly
      ? await this.findActivePcnRoleAssignmentIds(userId)
      : [];

    const visible = await this.buildVisibleQuery(
      userId,
      organizationAssignmentId,
      pcnRoleAssignmentIds,
      pcnOnly,
    );
    visible.andWhere('r.id = :historyRecommendationId', {
      historyRecommendationId: recommendationId,
    });

    if ((await visible.getCount()) === 0) {
      throw new NotFoundException('Recommendation not found.');
    }

    const rows = await this.assignmentRepository.find({
      where: { recommendationId },
      relations: {
        responsibleUser: true,
        assigner: true,
        previousAssignment: { responsibleUser: true },
      },
      order: { createdAt: 'ASC' },
    });

    const assignmentIds = rows.map((row) => row.id);
    const escalations = assignmentIds.length
      ? await this.dataSource.getRepository(RecommendationEscalation).find({
          where: assignmentIds.map((assignmentId) => ({ assignmentId })),
          relations: { assignedCoordinator: true, resolver: true },
          order: { escalatedAt: 'ASC' },
        })
      : [];
    const byAssignment = new Map<string, RecommendationEscalation[]>();
    for (const item of escalations) {
      const list = byAssignment.get(item.assignmentId) ?? [];
      list.push(item);
      byAssignment.set(item.assignmentId, list);
    }

    return rows.map((row) => {
      const rowEscalations = byAssignment.get(row.id) ?? [];
      const latest = rowEscalations[rowEscalations.length - 1] ?? null;
      return {
        assignmentId: row.id,
        status: row.status,
        targetLevel: row.targetLevel,
        responsibleUser: person(row.responsibleUser),
        assignedBy: person(row.assigner),
        dueDate: row.dueDate,
        declineReason: row.declineReason,
        reassignmentReason: row.reassignmentReason,
        createdAt: row.createdAt,
        escalation: latest
          ? escalationInfo(
              latest,
              row.previousAssignment?.responsibleUser,
              row.responsibleUser,
            )
          : null,
      };
    });
  }

  private async buildVisibleQuery(
    userId: string,
    organizationAssignmentId?: string,
    pcnRoleAssignmentIds?: string[],
    pcnOnly = false,
  ): Promise<SelectQueryBuilder<CaseRecommendationAssignment>> {
    const qb = this.assignmentRepository
      .createQueryBuilder('a')
      .innerJoinAndSelect('a.recommendation', 'r')
      .innerJoinAndSelect('r.case', 'c')
      .innerJoinAndSelect('r.caseContributingFactor', 'ccf')
      .leftJoinAndSelect('ccf.contributingFactor', 'cf')
      .innerJoinAndSelect('a.responsibleUser', 'ru')
      .leftJoinAndSelect('a.previousAssignment', 'pa')
      .leftJoinAndSelect('pa.responsibleUser', 'pru')
      .leftJoinAndMapOne(
        'a.latestEscalation',
        RecommendationEscalation,
        'esc',
        `esc.assignmentId IN (
          SELECT ea.id FROM caseRecommendationAssignments ea
          WHERE ea.recommendationId = r.id
        )
        AND esc.id = (
          SELECT es2.id FROM recommendationEscalations es2
          INNER JOIN caseRecommendationAssignments ea2 ON ea2.id = es2.assignmentId
          WHERE ea2.recommendationId = r.id
          ORDER BY es2.escalatedAt DESC, es2.id DESC LIMIT 1
        )`,
      )
      .leftJoinAndSelect('esc.assignedCoordinator', 'coord')
      .leftJoinAndSelect('esc.resolver', 'resolver')
      .leftJoinAndMapOne(
        'a.latestSubmission',
        RecommendationCompletionSubmission,
        'sub',
        `sub.id = (
          SELECT s2.id FROM recommendationCompletionSubmissions s2
          WHERE s2.assignmentId = a.id
          ORDER BY s2.submittedAt DESC, s2.id DESC LIMIT 1
        )`,
      )
      .where(
        'NOT EXISTS (SELECT 1 FROM caseRecommendationAssignments nx WHERE nx.previousAssignmentId = a.id)',
      )
      .andWhere('r.isActive = :activeRecommendation', {
        activeRecommendation: true,
      });

    let scopeSql: string | null = null;
    if (organizationAssignmentId) {
      const assignment = await this.reportScopeService.getActiveAssignment(
        userId,
        organizationAssignmentId,
      );
      const scopeQb = this.dataSource
        .getRepository(Case)
        .createQueryBuilder('case')
        .select('case.id');
      await this.reportScopeService.applyAssignmentScope(scopeQb, assignment);
      scopeSql = scopeQb.getQuery();
      qb.setParameters(scopeQb.getParameters());
    }

    qb.andWhere(
      new Brackets((visibility) => {
        if (pcnOnly) {
          visibility.where('1 = 0');
        } else {
          // Include current and previous assignments held by this user.
          visibility
            .where('a.responsibleUserId = :viewerId', {
              viewerId: userId,
            })
            .orWhere(`EXISTS (
              SELECT 1
              FROM caseRecommendationAssignments historicalAssignment
              WHERE historicalAssignment.recommendationId = r.id
                AND historicalAssignment.responsibleUserId = :viewerId
            )`, { viewerId: userId });
        }

        if (scopeSql) {
          visibility.orWhere(`r.caseId IN (${scopeSql})`);
        }

        if (pcnRoleAssignmentIds?.length) {
          visibility.orWhere(
            `EXISTS (
              SELECT 1
              FROM recommendationEscalations pcnEsc
              INNER JOIN caseRecommendationAssignments pcnAssignment
                ON pcnAssignment.id = pcnEsc.assignmentId
              WHERE pcnAssignment.recommendationId = r.id
                AND pcnEsc.assignedCoordinatorUserId = :pcnViewerId
                AND pcnEsc.coordinatorRoleAssignmentId IN (:...pcnRoleAssignmentIds)
            )`,
            {
              pcnViewerId: userId,
              pcnRoleAssignmentIds,
            },
          );
        }
      }),
    );

    return qb;
  }

  private applyFilters(
    qb: SelectQueryBuilder<CaseRecommendationAssignment>,
    query: ListRecommendationsQueryDto,
  ): void {
    if (query.search) {
      qb.andWhere(
        new Brackets((s) => {
          s.where('c.caseNumber LIKE :search').orWhere(
            'r.recommendation LIKE :search',
          );
        }),
      ).setParameter('search', `%${query.search}%`);
    }
    if (query.caseType)
      qb.andWhere('c.caseType = :caseType', { caseType: query.caseType });
    if (query.assignmentStatus) {
      qb.andWhere('a.status = :assignmentStatus', {
        assignmentStatus: query.assignmentStatus,
      });
    }
    if (query.responsibleUserId) {
      qb.andWhere('a.responsibleUserId = :filterResponsibleUserId', {
        filterResponsibleUserId: query.responsibleUserId,
      });
    }

    if (query.facilityId || query.subCountyId || query.countyId) {
      // A case belongs to a facility through its reporting facility, its
      // responsible facility, or the facility of its community unit.
      qb.leftJoin('c.communityUnit', 'filterCommunityUnit').leftJoin(
        'filterCommunityUnit.facility',
        'filterCommunityFacility',
      );
      const facilityRepo = this.dataSource.getRepository(Facility);
      const matchesFacility = (condition: string) =>
        `(c.facilityId ${condition} OR c.responsibleFacilityId ${condition} OR filterCommunityFacility.id ${condition})`;

      if (query.facilityId) {
        qb.andWhere(matchesFacility('= :filterFacilityId'), {
          filterFacilityId: query.facilityId,
        });
      }
      if (query.subCountyId) {
        const subCountyFacilities = facilityRepo
          .createQueryBuilder('lfs')
          .select('lfs.id')
          .where('lfs.subCountyId = :filterSubCountyId')
          .getQuery();
        qb.andWhere(matchesFacility(`IN (${subCountyFacilities})`), {
          filterSubCountyId: query.subCountyId,
        });
      }
      if (query.countyId) {
        const countyFacilities = facilityRepo
          .createQueryBuilder('lfc')
          .select('lfc.id')
          .innerJoin('lfc.subCounty', 'lfcsc')
          .where('lfcsc.countyId = :filterCountyId')
          .getQuery();
        qb.andWhere(matchesFacility(`IN (${countyFacilities})`), {
          filterCountyId: query.countyId,
        });
      }
    }

    switch (query.completionStatus) {
      case RecommendationCompletionFilter.NOT_SUBMITTED:
        qb.andWhere('sub.id IS NULL');
        break;
      case RecommendationCompletionFilter.PENDING_VERIFICATION:
        qb.andWhere('sub.status = :completionStatus', {
          completionStatus: RecommendationCompletionStatus.PENDING,
        });
        break;
      case RecommendationCompletionFilter.RETURNED:
        qb.andWhere('sub.status = :completionStatus', {
          completionStatus: RecommendationCompletionStatus.RETURNED,
        });
        break;
      case RecommendationCompletionFilter.VERIFIED:
        qb.andWhere('sub.status = :completionStatus', {
          completionStatus: RecommendationCompletionStatus.VERIFIED,
        });
        break;
    }

    if (query.overdue) {
      qb.andWhere('a.dueDate < :today', {
        today: new Date().toISOString().slice(0, 10),
      })
        .andWhere('a.status IN (:...openAssignmentStatuses)', {
          openAssignmentStatuses: OPEN_ASSIGNMENT_STATUSES,
        })
        .andWhere('(sub.id IS NULL OR sub.status <> :verifiedStatus)', {
          verifiedStatus: RecommendationCompletionStatus.VERIFIED,
        });
    }
  }

  private toItem(row: AssignmentRow): RecommendationListItemDto {
    const completion = completionLabel(row.latestSubmission?.status);
    const previous = row.previousAssignment ?? null;
    return {
      recommendationId: row.recommendation.id,
      recommendation: row.recommendation.recommendation,
      caseNumber: row.recommendation.case.caseNumber,
      caseType: row.recommendation.case.caseType,
      contributingFactor:
        row.recommendation.caseContributingFactor?.contributingFactor?.name ??
        null,
      currentAssignment: {
        id: row.id,
        status: row.status,
        targetLevel: row.targetLevel,
        responsibleUser: person(row.responsibleUser),
        dueDate: row.dueDate,
        isOverdue: isOverdue(row.dueDate, row.status, completion),
      },
      completionStatus: completion,
      previousAssignment: previous
        ? {
            id: previous.id,
            targetLevel: previous.targetLevel,
            status: previous.status,
            responsibleUser: person(previous.responsibleUser),
          }
        : null,
      escalation: escalationInfo(
        row.latestEscalation,
        previous?.responsibleUser,
        row.responsibleUser,
      ),
      createdAt: row.recommendation.createdAt,
    };
  }
}
