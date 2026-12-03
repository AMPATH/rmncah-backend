import { Injectable } from '@nestjs/common';

import { CaseRecommendation } from '../../recommendations/entities/case-recommendation.entity.js';
import { CaseRecommendationAssignment } from '../../recommendation-assignments/entities/case-recommendation-assignment.entity.js';
import { RecommendationEscalation } from '../../recommendation-escalations/entities/recommendation-escalation.entity.js';
import {
  RecommendationEscalationStatus,
  RecommendationEscalationType,
} from '../../recommendation-escalations/enums/recommendation-escalation.enum.js';
import { ReportsQueryDto } from '../dto/reports-query.dto.js';
import { ReportQueryService } from './report-query.service.js';

@Injectable()
export class EscalationReportsService {
  constructor(
    private readonly reportQueryService: ReportQueryService,
  ) {}

  async getEscalations(
    query: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    const scopedQuery = await this.reportQueryService.buildScopedQuery(
      userId,
      assignmentId,
      query,
    );

    const reportQuery = scopedQuery
      .clone()
      .innerJoin(
        CaseRecommendation,
        'recommendation',
        'recommendation.caseId = case.id',
      )
      .innerJoin(
        CaseRecommendationAssignment,
        'assignment',
        'assignment.recommendationId = recommendation.id',
      )
      .innerJoin(
        RecommendationEscalation,
        'escalation',
        'escalation.assignmentId = assignment.id',
      );

    const totalResult = await reportQuery
      .clone()
      .select('COUNT(DISTINCT escalation.id)', 'total')
      .getRawOne<{ total: string | number }>();

    const typeRows = await reportQuery
      .clone()
      .select('escalation.type', 'type')
      .addSelect('COUNT(DISTINCT escalation.id)', 'count')
      .groupBy('escalation.type')
      .getRawMany<{ type: string; count: string | number }>();

    const statusRows = await reportQuery
      .clone()
      .select('escalation.status', 'status')
      .addSelect('COUNT(DISTINCT escalation.id)', 'count')
      .groupBy('escalation.status')
      .getRawMany<{ status: string; count: string | number }>();

    const typeCounts = new Map(
      typeRows.map((row) => [row.type, Number(row.count)]),
    );
    const statusCounts = new Map(
      statusRows.map((row) => [row.status, Number(row.count)]),
    );

    const summary = {
      byType: Object.values(RecommendationEscalationType).map((type) => ({
        type,
        count: typeCounts.get(type) ?? 0,
      })),
      byStatus: Object.values(RecommendationEscalationStatus).map((status) => ({
        status,
        count: statusCounts.get(status) ?? 0,
      })),
    };

    const page = query.page ?? 1;
    const limit = query.limit ?? 25;

    const rows = await reportQuery
      .clone()
      .select('escalation.id', 'escalationId')
      .addSelect('escalation.type', 'escalationType')
      .addSelect('escalation.status', 'escalationStatus')
      .addSelect('escalation.escalatedAt', 'escalatedAt')
      .addSelect(
        'escalation.assignedCoordinatorUserId',
        'coordinatorUserId',
      )
      .addSelect(
        'escalation.coordinatorRoleAssignmentId',
        'coordinatorRoleAssignmentId',
      )
      .addSelect('escalation.resolvedAt', 'resolvedAt')
      .addSelect('escalation.resolvedBy', 'resolvedBy')
      .addSelect('escalation.resolutionReason', 'resolutionReason')
      .addSelect('assignment.id', 'assignmentId')
      .addSelect('assignment.status', 'assignmentStatus')
      .addSelect('assignment.targetLevel', 'targetLevel')
      .addSelect('assignment.classification', 'classification')
      .addSelect('assignment.countyId', 'countyId')
      .addSelect('assignment.subCountyId', 'subCountyId')
      .addSelect('assignment.facilityId', 'facilityId')
      .addSelect('assignment.communityUnitId', 'communityUnitId')
      .addSelect('assignment.responsibleUserId', 'responsibleUserId')
      .addSelect('assignment.dueDate', 'dueDate')
      .addSelect('assignment.createdAt', 'assignedAt')
      .addSelect('recommendation.id', 'recommendationId')
      .addSelect('recommendation.recommendation', 'recommendationText')
      .addSelect('case.id', 'caseId')
      .addSelect('case.caseNumber', 'caseNumber')
      .addSelect('case.caseType', 'caseType')
      .addSelect('case.status', 'caseStatus')
      .orderBy('escalation.escalatedAt', 'DESC')
      .addOrderBy('escalation.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getRawMany();

    return {
      total: Number(totalResult?.total ?? 0),
      page,
      limit,
      summary,
      escalations: rows.map((row) => ({
        escalationId: row.escalationId,
        type: row.escalationType,
        status: row.escalationStatus,
        escalatedAt: row.escalatedAt,
        coordinatorUserId: row.coordinatorUserId,
        coordinatorRoleAssignmentId: row.coordinatorRoleAssignmentId,
        resolution: row.resolvedAt
          ? {
              resolvedAt: row.resolvedAt,
              resolvedBy: row.resolvedBy,
              reason: row.resolutionReason,
            }
          : null,
        case: {
          caseId: row.caseId,
          caseNumber: row.caseNumber,
          caseType: row.caseType,
          status: row.caseStatus,
        },
        recommendation: {
          recommendationId: row.recommendationId,
          text: row.recommendationText,
        },
        assignment: {
          assignmentId: row.assignmentId,
          status: row.assignmentStatus,
          targetLevel: row.targetLevel,
          classification: row.classification,
          target: {
            countyId: row.countyId,
            subCountyId: row.subCountyId,
            facilityId: row.facilityId,
            communityUnitId: row.communityUnitId,
          },
          responsibleUserId: row.responsibleUserId,
          dueDate: row.dueDate,
          assignedAt: row.assignedAt,
        },
      })),
    };
  }
}
