import { Injectable } from '@nestjs/common';

import { CaseStatusHistory } from '../../cases/entities/case-status-history.entity.js';
import { CaseStatus, ReportingSetting } from '../../cases/enums/case.enum.js';
import { CaseRecommendation } from '../../recommendations/entities/case-recommendation.entity.js';
import { CaseRecommendationAssignment } from '../../recommendation-assignments/entities/case-recommendation-assignment.entity.js';
import {
  RecommendationAssignmentLevel,
  RecommendationAssignmentStatus,
} from '../../recommendation-assignments/enums/recommendation-assignment.enum.js';
import { RecommendationCompletionSubmission } from '../../recommendation-activities/entities/recommendation-completion-submission.entity.js';
import { RecommendationCompletionStatus } from '../../recommendation-activities/enums/recommendation-completion-status.enum.js';

import { ReportsQueryDto } from '../dto/reports-query.dto.js';
import { ReportQueryService } from './report-query.service.js';

@Injectable()
export class PerformanceReportsService {
  constructor(
    private readonly reportQueryService: ReportQueryService,
  ) {}

  async getPerformance(
    query: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    const scopedQuery = await this.reportQueryService.buildScopedQuery(
      userId,
      assignmentId,
      query,
    );

    /*
     * Review performance
     *
     * Select only the first REVIEW_COMPLETED transition for each case.
     * This prevents reopened cases and subsequent reviews from changing
     * the initial review turnaround metric.
     */
    const reviewQuery = scopedQuery
      .clone()
      .leftJoin(
        CaseStatusHistory,
        'reviewHistory',
        `reviewHistory.caseId = case.id
         AND reviewHistory.toStatus = :reviewCompletedStatus
         AND NOT EXISTS (
           SELECT 1
           FROM caseStatusHistory earlierReview
           WHERE earlierReview.caseId = case.id
             AND earlierReview.toStatus = :reviewCompletedStatus
             AND (
               earlierReview.changedAt < reviewHistory.changedAt
               OR (
                 earlierReview.changedAt = reviewHistory.changedAt
                 AND earlierReview.id < reviewHistory.id
               )
             )
         )`,
        { reviewCompletedStatus: CaseStatus.REVIEW_COMPLETED },
      );

    const reviewSummary = await reviewQuery
      .clone()
      .select('COUNT(DISTINCT case.id)', 'totalCases')
      .addSelect('COUNT(DISTINCT reviewHistory.id)', 'completedReviews')
      .addSelect(
        `SUM(CASE WHEN reviewHistory.id IS NULL THEN 1 ELSE 0 END)`,
        'pendingReviews',
      )
      .addSelect(
        `AVG(
          TIMESTAMPDIFF(
            HOUR,
            case.notificationDate,
            reviewHistory.changedAt
          )
        )`,
        'averageTurnaroundHours',
      )
      .addSelect(
        `SUM(
          CASE
            WHEN reviewHistory.id IS NOT NULL
             AND DATEDIFF(
               DATE(reviewHistory.changedAt),
               case.notificationDate
             ) <= CASE
               WHEN case.reportingSetting = :facilitySetting THEN 7
               WHEN case.reportingSetting = :communitySetting THEN 14
               ELSE 0
             END
            THEN 1
            ELSE 0
          END
        )`,
        'onTimeReviews',
      )
      .addSelect(
        `SUM(
          CASE
            WHEN reviewHistory.id IS NOT NULL
             AND DATEDIFF(
               DATE(reviewHistory.changedAt),
               case.notificationDate
             ) > CASE
               WHEN case.reportingSetting = :facilitySetting THEN 7
               WHEN case.reportingSetting = :communitySetting THEN 14
               ELSE 0
             END
            THEN 1
            ELSE 0
          END
        )`,
        'lateReviews',
      )
      .setParameters({
        facilitySetting: ReportingSetting.FACILITY,
        communitySetting: ReportingSetting.COMMUNITY,
      })
      .getRawOne<{
        totalCases: string | number;
        completedReviews: string | number;
        pendingReviews: string | number;
        averageTurnaroundHours: string | number | null;
        onTimeReviews: string | number | null;
        lateReviews: string | number | null;
      }>();

    const reviewRows = await reviewQuery
      .clone()
      .select('case.id', 'caseId')
      .addSelect('case.caseNumber', 'caseNumber')
      .addSelect('case.caseType', 'caseType')
      .addSelect('case.reportingSetting', 'reportingSetting')
      .addSelect('case.notificationDate', 'notificationDate')
      .addSelect('reviewHistory.changedAt', 'reviewCompletedAt')
      .addSelect(
        `CASE
          WHEN reviewHistory.id IS NULL THEN NULL
          WHEN case.reportingSetting = :facilitySetting THEN 7
          WHEN case.reportingSetting = :communitySetting THEN 14
          ELSE NULL
        END`,
        'reviewDeadlineDays',
      )
      .addSelect(
        `CASE
          WHEN reviewHistory.id IS NULL THEN NULL
          WHEN DATEDIFF(
            DATE(reviewHistory.changedAt),
            case.notificationDate
          ) <= CASE
            WHEN case.reportingSetting = :facilitySetting THEN 7
            WHEN case.reportingSetting = :communitySetting THEN 14
            ELSE 0
          END
          THEN 'ON_TIME'
          ELSE 'LATE'
        END`,
        'reviewTimeliness',
      )
      .addSelect(
        `CASE
          WHEN reviewHistory.id IS NULL THEN NULL
          ELSE TIMESTAMPDIFF(
            HOUR,
            case.notificationDate,
            reviewHistory.changedAt
          )
        END`,
        'turnaroundHours',
      )
      .setParameters({
        facilitySetting: ReportingSetting.FACILITY,
        communitySetting: ReportingSetting.COMMUNITY,
      })
      .orderBy('case.notificationDate', 'DESC')
      .addOrderBy('case.id', 'ASC')
      .skip(((query.page ?? 1) - 1) * (query.limit ?? 25))
      .take(query.limit ?? 25)
      .getRawMany();

    /*
     * Recommendation performance
     *
     * Keep historical assignment statuses visible. The latest submission
     * determines the current verification outcome for each assignment.
     */
    const assignmentQuery = scopedQuery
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

    const assignmentSummary = await assignmentQuery
      .clone()
      .select('COUNT(DISTINCT assignment.id)', 'totalAssignments')
      .addSelect(
        `COUNT(DISTINCT CASE
          WHEN assignment.acceptedAt IS NOT NULL THEN assignment.id
        END)`,
        'acceptedAssignments',
      )
      .addSelect(
        `AVG(CASE
          WHEN assignment.acceptedAt IS NOT NULL
          THEN TIMESTAMPDIFF(
            HOUR,
            assignment.createdAt,
            assignment.acceptedAt
          )
          ELSE NULL
        END)`,
        'averageAcceptanceHours',
      )
      .addSelect(
        `COUNT(DISTINCT CASE
          WHEN completion.status = :verifiedStatus THEN assignment.id
        END)`,
        'verifiedAssignments',
      )
      .addSelect(
        `AVG(CASE
          WHEN completion.status = :verifiedStatus
           AND completion.reviewedAt IS NOT NULL
          THEN TIMESTAMPDIFF(
            HOUR,
            assignment.createdAt,
            completion.reviewedAt
          )
          ELSE NULL
        END)`,
        'averageVerifiedCompletionHours',
      )
      .addSelect(
        `COUNT(DISTINCT CASE
          WHEN assignment.dueDate < CURDATE()
           AND assignment.status NOT IN (:...excludedOverdueStatuses)
          THEN assignment.id
        END)`,
        'overdueAssignments',
      )
      .setParameters({
        verifiedStatus: RecommendationCompletionStatus.VERIFIED,
        excludedOverdueStatuses: [
          RecommendationAssignmentStatus.CANCELLED,
          RecommendationAssignmentStatus.SUPERSEDED,
          RecommendationAssignmentStatus.COMPLETED,
        ],
      })
      .getRawOne<{
        totalAssignments: string | number;
        acceptedAssignments: string | number;
        averageAcceptanceHours: string | number | null;
        verifiedAssignments: string | number;
        averageVerifiedCompletionHours: string | number | null;
        overdueAssignments: string | number;
      }>();

    const targetLevelRows = await assignmentQuery
      .clone()
      .select('assignment.targetLevel', 'targetLevel')
      .addSelect('COUNT(DISTINCT assignment.id)', 'totalAssignments')
      .addSelect(
        `COUNT(DISTINCT CASE
          WHEN assignment.acceptedAt IS NOT NULL THEN assignment.id
        END)`,
        'acceptedAssignments',
      )
      .addSelect(
        `COUNT(DISTINCT CASE
          WHEN completion.status = :verifiedStatus THEN assignment.id
        END)`,
        'verifiedAssignments',
      )
      .addSelect(
        `COUNT(DISTINCT CASE
          WHEN assignment.dueDate < CURDATE()
           AND assignment.status NOT IN (:...excludedOverdueStatuses)
          THEN assignment.id
        END)`,
        'overdueAssignments',
      )
      .groupBy('assignment.targetLevel')
      .setParameters({
        verifiedStatus: RecommendationCompletionStatus.VERIFIED,
        excludedOverdueStatuses: [
          RecommendationAssignmentStatus.CANCELLED,
          RecommendationAssignmentStatus.SUPERSEDED,
          RecommendationAssignmentStatus.COMPLETED,
        ],
      })
      .getRawMany<{
        targetLevel: RecommendationAssignmentLevel;
        totalAssignments: string | number;
        acceptedAssignments: string | number;
        verifiedAssignments: string | number;
        overdueAssignments: string | number;
      }>();

    const assignmentRows = await assignmentQuery
      .clone()
      .select('assignment.id', 'assignmentId')
      .addSelect('case.id', 'caseId')
      .addSelect('case.caseNumber', 'caseNumber')
      .addSelect('case.caseType', 'caseType')
      .addSelect('assignment.targetLevel', 'targetLevel')
      .addSelect('assignment.classification', 'classification')
      .addSelect('assignment.status', 'assignmentStatus')
      .addSelect('assignment.createdAt', 'assignedAt')
      .addSelect('assignment.acceptedAt', 'acceptedAt')
      .addSelect('assignment.dueDate', 'dueDate')
      .addSelect('completion.id', 'latestSubmissionId')
      .addSelect('completion.status', 'completionStatus')
      .addSelect('completion.submittedAt', 'submittedAt')
      .addSelect('completion.reviewedAt', 'reviewedAt')
      .addSelect(
        `CASE
          WHEN completion.status = :verifiedStatus THEN 1
          ELSE 0
        END`,
        'verified',
      )
      .addSelect(
        `CASE
          WHEN assignment.dueDate < CURDATE()
           AND assignment.status NOT IN (:...excludedOverdueStatuses)
          THEN 1
          ELSE 0
        END`,
        'overdue',
      )
      .setParameters({
        verifiedStatus: RecommendationCompletionStatus.VERIFIED,
        excludedOverdueStatuses: [
          RecommendationAssignmentStatus.CANCELLED,
          RecommendationAssignmentStatus.SUPERSEDED,
          RecommendationAssignmentStatus.COMPLETED,
        ],
      })
      .orderBy('assignment.createdAt', 'DESC')
      .addOrderBy('assignment.id', 'ASC')
      .skip(((query.page ?? 1) - 1) * (query.limit ?? 25))
      .take(query.limit ?? 25)
      .getRawMany();

    const totalAssignments = Number(
      assignmentSummary?.totalAssignments ?? 0,
    );
    const acceptedAssignments = Number(
      assignmentSummary?.acceptedAssignments ?? 0,
    );
    const verifiedAssignments = Number(
      assignmentSummary?.verifiedAssignments ?? 0,
    );

    const completedReviews = Number(reviewSummary?.completedReviews ?? 0);
    const onTimeReviews = Number(reviewSummary?.onTimeReviews ?? 0);
    const lateReviews = Number(reviewSummary?.lateReviews ?? 0);

    return {
      reviewPerformance: {
        totalCases: Number(reviewSummary?.totalCases ?? 0),
        completedReviews,
        pendingReviews: Number(reviewSummary?.pendingReviews ?? 0),
        averageTurnaroundHours:
          reviewSummary?.averageTurnaroundHours == null
            ? null
            : Number(reviewSummary.averageTurnaroundHours),
        onTimeReviews,
        lateReviews,
        timelinessRate:
          completedReviews > 0
            ? Number(((onTimeReviews / completedReviews) * 100).toFixed(2))
            : null,
        reviews: reviewRows.map((row) => ({
          caseId: row.caseId,
          caseNumber: row.caseNumber,
          caseType: row.caseType,
          reportingSetting: row.reportingSetting,
          notificationDate: row.notificationDate,
          reviewCompletedAt: row.reviewCompletedAt,
          reviewDeadlineDays:
            row.reviewDeadlineDays == null
              ? null
              : Number(row.reviewDeadlineDays),
          reviewTimeliness: row.reviewTimeliness,
          turnaroundHours:
            row.turnaroundHours == null
              ? null
              : Number(row.turnaroundHours),
        })),
      },
      recommendationPerformance: {
        totalAssignments,
        acceptedAssignments,
        acceptanceRate:
          totalAssignments > 0
            ? Number(
                ((acceptedAssignments / totalAssignments) * 100).toFixed(2),
              )
            : null,
        averageAcceptanceHours:
          assignmentSummary?.averageAcceptanceHours == null
            ? null
            : Number(assignmentSummary.averageAcceptanceHours),
        verifiedAssignments,
        verificationRate:
          totalAssignments > 0
            ? Number(
                ((verifiedAssignments / totalAssignments) * 100).toFixed(2),
              )
            : null,
        averageVerifiedCompletionHours:
          assignmentSummary?.averageVerifiedCompletionHours == null
            ? null
            : Number(assignmentSummary.averageVerifiedCompletionHours),
        overdueAssignments: Number(
          assignmentSummary?.overdueAssignments ?? 0,
        ),
        byTargetLevel: Object.values(RecommendationAssignmentLevel).map(
          (targetLevel) => {
            const row = targetLevelRows.find(
              (item) => item.targetLevel === targetLevel,
            );

            return {
              targetLevel,
              totalAssignments: Number(row?.totalAssignments ?? 0),
              acceptedAssignments: Number(row?.acceptedAssignments ?? 0),
              verifiedAssignments: Number(row?.verifiedAssignments ?? 0),
              overdueAssignments: Number(row?.overdueAssignments ?? 0),
            };
          },
        ),
        assignments: assignmentRows.map((row) => ({
          assignmentId: row.assignmentId,
          caseId: row.caseId,
          caseNumber: row.caseNumber,
          caseType: row.caseType,
          targetLevel: row.targetLevel,
          classification: row.classification,
          assignmentStatus: row.assignmentStatus,
          assignedAt: row.assignedAt,
          acceptedAt: row.acceptedAt,
          dueDate: row.dueDate,
          completion: row.latestSubmissionId
            ? {
                submissionId: row.latestSubmissionId,
                status: row.completionStatus,
                submittedAt: row.submittedAt,
                reviewedAt: row.reviewedAt,
                verified:
                  row.completionStatus ===
                  RecommendationCompletionStatus.VERIFIED,
              }
            : null,
          overdue: Number(row.overdue) === 1,
        })),
      },
      page: query.page ?? 1,
      limit: query.limit ?? 25,
    };
  }
}
