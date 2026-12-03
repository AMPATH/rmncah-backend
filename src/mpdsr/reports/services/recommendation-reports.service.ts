import { Injectable } from '@nestjs/common';

import { CaseRecommendation } from '../../recommendations/entities/case-recommendation.entity.js';
import { CaseRecommendationAssignment } from '../../recommendation-assignments/entities/case-recommendation-assignment.entity.js';
import { RecommendationCompletionSubmission } from '../../recommendation-activities/entities/recommendation-completion-submission.entity.js';
import { RecommendationCompletionStatus } from '../../recommendation-activities/enums/recommendation-completion-status.enum.js';
import {
  RecommendationAssignmentLevel,
  RecommendationAssignmentStatus,
  RecommendationClassification,
} from '../../recommendation-assignments/enums/recommendation-assignment.enum.js';
import { ReportsQueryDto } from '../dto/reports-query.dto.js';
import { ReportQueryService } from './report-query.service.js';

@Injectable()
export class RecommendationReportsService {
  constructor(
    private readonly reportQueryService: ReportQueryService,
  ) {}

  async getRecommendations(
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
        'recommendation.caseContributingFactor',
        'caseFactor',
      )
      .innerJoin(
        CaseRecommendationAssignment,
        'assignment',
        'assignment.recommendationId = recommendation.id',
      )
      .leftJoin(
        RecommendationCompletionSubmission,
        'completion',
        `completion.assignmentId = assignment.id
         AND NOT EXISTS (
           SELECT 1
           FROM recommendationCompletionSubmissions newer
           WHERE newer.assignmentId = assignment.id
             AND (
               newer.submittedAt > completion.submittedAt
               OR (
                 newer.submittedAt = completion.submittedAt
                 AND newer.id > completion.id
               )
             )
         )`,
      )
      .andWhere('recommendation.isActive = :recommendationActive', {
        recommendationActive: true,
      })
      .andWhere('caseFactor.isActive = :caseFactorActive', {
        caseFactorActive: true,
      });

    const totalResult = await reportQuery
      .clone()
      .select('COUNT(DISTINCT assignment.id)', 'total')
      .getRawOne<{ total: string | number }>();

    const assignmentStatusRows = await reportQuery
      .clone()
      .select('assignment.status', 'status')
      .addSelect('COUNT(DISTINCT assignment.id)', 'count')
      .groupBy('assignment.status')
      .getRawMany<{ status: string; count: string | number }>();

    const targetLevelRows = await reportQuery
      .clone()
      .select('assignment.targetLevel', 'targetLevel')
      .addSelect('COUNT(DISTINCT assignment.id)', 'count')
      .groupBy('assignment.targetLevel')
      .getRawMany<{ targetLevel: string; count: string | number }>();

    const classificationRows = await reportQuery
      .clone()
      .select('assignment.classification', 'classification')
      .addSelect('COUNT(DISTINCT assignment.id)', 'count')
      .groupBy('assignment.classification')
      .getRawMany<{ classification: string; count: string | number }>();

    const completionStatusRows = await reportQuery
      .clone()
      .select(
        `COALESCE(completion.status, 'NO_SUBMISSION')`,
        'completionStatus',
      )
      .addSelect('COUNT(DISTINCT assignment.id)', 'count')
      .groupBy(`COALESCE(completion.status, 'NO_SUBMISSION')`)
      .getRawMany<{ completionStatus: string; count: string | number }>();

    const assignmentStatusCounts = new Map(
      assignmentStatusRows.map((row) => [row.status, Number(row.count)]),
    );
    const targetLevelCounts = new Map(
      targetLevelRows.map((row) => [row.targetLevel, Number(row.count)]),
    );
    const classificationCounts = new Map(
      classificationRows.map((row) => [
        row.classification,
        Number(row.count),
      ]),
    );
    const completionStatusCounts = new Map(
      completionStatusRows.map((row) => [
        row.completionStatus,
        Number(row.count),
      ]),
    );

    const summary = {
      byAssignmentStatus: Object.values(RecommendationAssignmentStatus).map(
        (status) => ({
          status,
          count: assignmentStatusCounts.get(status) ?? 0,
        }),
      ),
      byTargetLevel: Object.values(RecommendationAssignmentLevel).map(
        (targetLevel) => ({
          targetLevel,
          count: targetLevelCounts.get(targetLevel) ?? 0,
        }),
      ),
      byClassification: Object.values(RecommendationClassification).map(
        (classification) => ({
          classification,
          count: classificationCounts.get(classification) ?? 0,
        }),
      ),
      byCompletionStatus: [
        ...Object.values(RecommendationCompletionStatus).map(
          (completionStatus) => ({
            completionStatus,
            count: completionStatusCounts.get(completionStatus) ?? 0,
          }),
        ),
        {
          completionStatus: 'NO_SUBMISSION',
          count: completionStatusCounts.get('NO_SUBMISSION') ?? 0,
        },
      ],
    };

    const page = query.page ?? 1;
    const limit = query.limit ?? 25;

    const rows = await reportQuery
      .clone()
      .select('assignment.id', 'assignmentId')
      .addSelect('recommendation.id', 'recommendationId')
      .addSelect('recommendation.recommendation', 'recommendation')
      .addSelect('recommendation.source', 'recommendationSource')
      .addSelect('case.id', 'caseId')
      .addSelect('case.caseNumber', 'caseNumber')
      .addSelect('case.caseType', 'caseType')
      .addSelect('assignment.classification', 'classification')
      .addSelect('assignment.targetLevel', 'targetLevel')
      .addSelect('assignment.countyId', 'countyId')
      .addSelect('assignment.subCountyId', 'subCountyId')
      .addSelect('assignment.facilityId', 'facilityId')
      .addSelect('assignment.communityUnitId', 'communityUnitId')
      .addSelect('assignment.responsibleUserId', 'responsibleUserId')
      .addSelect('assignment.status', 'assignmentStatus')
      .addSelect('assignment.dueDate', 'dueDate')
      .addSelect('assignment.acceptedAt', 'acceptedAt')
      .addSelect('assignment.createdAt', 'assignedAt')
      .addSelect('completion.id', 'latestSubmissionId')
      .addSelect('completion.status', 'completionStatus')
      .addSelect('completion.submittedAt', 'submittedAt')
      .addSelect('completion.reviewedAt', 'reviewedAt')
      .addSelect('completion.reviewRemarks', 'reviewRemarks')
      .orderBy('assignment.createdAt', 'DESC')
      .addOrderBy('assignment.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getRawMany();

    return {
      total: Number(totalResult?.total ?? 0),
      page,
      limit,
      summary,
      assignments: rows.map((row) => ({
        assignmentId: row.assignmentId,
        recommendationId: row.recommendationId,
        recommendation: row.recommendation,
        recommendationSource: row.recommendationSource,
        caseId: row.caseId,
        caseNumber: row.caseNumber,
        caseType: row.caseType,
        classification: row.classification,
        targetLevel: row.targetLevel,
        target: {
          countyId: row.countyId,
          subCountyId: row.subCountyId,
          facilityId: row.facilityId,
          communityUnitId: row.communityUnitId,
        },
        responsibleUserId: row.responsibleUserId,
        assignmentStatus: row.assignmentStatus,
        dueDate: row.dueDate,
        acceptedAt: row.acceptedAt,
        assignedAt: row.assignedAt,
        completion: row.latestSubmissionId
          ? {
              submissionId: row.latestSubmissionId,
              status: row.completionStatus,
              submittedAt: row.submittedAt,
              reviewedAt: row.reviewedAt,
              reviewRemarks: row.reviewRemarks,
              verified:
                row.completionStatus === RecommendationCompletionStatus.VERIFIED,
            }
          : null,
      })),
    };
  }
}
