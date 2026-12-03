import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';

type ReportData = Record<string, any>;

@Injectable()
export class ExcelExportService {
  async export(data: ReportData): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'MPDSR';
    workbook.created = new Date();

    const addSheet = (
      name: string,
      columns: Array<{ header: string; key: string; width?: number }>,
      rows: Record<string, unknown>[],
    ) => {
      const sheet = workbook.addWorksheet(name);
      sheet.columns = columns;
      sheet.addRows(rows);
      sheet.getRow(1).font = { bold: true };
      sheet.views = [{ state: 'frozen', ySplit: 1 }];
      sheet.autoFilter = {
        from: 'A1',
        to: `${sheet.getColumn(columns.length).letter}1`,
      };
      return sheet;
    };

    const overview = data.overview ?? {};
    addSheet(
      'Overview',
      [
        { header: 'Metric', key: 'metric', width: 32 },
        { header: 'Value', key: 'value', width: 20 },
      ],
      [
        { metric: 'Total cases', value: overview.totalCases ?? 0 },
        { metric: 'Maternal deaths', value: overview.maternalDeaths ?? 0 },
        { metric: 'Perinatal deaths', value: overview.perinatalDeaths ?? 0 },
        { metric: 'Near misses', value: overview.nearMisses ?? 0 },
        ...(overview.byType ?? []).map((row: any) => ({
          metric: `Cases - ${row.caseType}`,
          value: row.count,
        })),
        ...(overview.byStatus ?? []).map((row: any) => ({
          metric: `Status - ${row.status}`,
          value: row.count,
        })),
      ],
    );

    addSheet(
      'Case Register',
      [
        { header: 'Case Number', key: 'caseNumber', width: 24 },
        { header: 'Case Type', key: 'caseType', width: 20 },
        { header: 'Status', key: 'status', width: 22 },
        { header: 'Reporting Setting', key: 'reportingSetting', width: 20 },
        { header: 'Notification Date', key: 'notificationDate', width: 22 },
        { header: 'Facility', key: 'facility', width: 32 },
        { header: 'MFL Code', key: 'mflCode', width: 16 },
        { header: 'Community Unit', key: 'communityUnit', width: 32 },
        { header: 'Birth Outcome', key: 'birthOutcome', width: 20 },
        { header: 'Final ICD-11 Code', key: 'finalCauseCode', width: 20 },
        { header: 'Final Cause', key: 'finalCause', width: 55 },
      ],
      (data.cases ?? []).map((item: any) => {
        const maternalCause = item.maternalDetails?.finalCause;
        const perinatalCause = item.perinatalDetails?.finalCause;
        const finalCause = maternalCause ?? perinatalCause;

        return {
          caseNumber: item.caseNumber,
          caseType: item.caseType,
          status: item.status,
          reportingSetting: item.reportingSetting,
          notificationDate: item.notificationDate,
          facility: item.facility?.name ?? item.responsibleFacility?.name ?? '',
          mflCode: item.facility?.mflCode ?? item.responsibleFacility?.mflCode ?? '',
          communityUnit: item.communityUnit?.name ?? '',
          birthOutcome: item.perinatalDetails?.birthOutcome ?? '',
          finalCauseCode: finalCause?.code ?? '',
          finalCause: finalCause?.description ?? '',
        };
      }),
    );

    const causes = data.causes ?? {};
    addSheet(
      'Causes',
      [
        { header: 'Case Group', key: 'group', width: 20 },
        { header: 'ICD-11 Code', key: 'code', width: 20 },
        { header: 'Final Cause', key: 'description', width: 60 },
        { header: 'Cases', key: 'count', width: 14 },
      ],
      [
        ...(causes.maternal ?? []).map((row: any) => ({
          group: 'Maternal',
          code: row.code,
          description: row.description,
          count: row.count,
        })),
        ...(causes.perinatal ?? []).map((row: any) => ({
          group: 'Perinatal',
          code: row.code,
          description: row.description,
          count: row.count,
        })),
      ],
    );

    const trends = data.trends ?? {};
    const trendPeriods = [
      ...(trends.months ?? []).map((item: any) => ({
        periodType: 'MONTHLY',
        ...item,
      })),
      ...(trends.years ?? []).map((item: any) => ({
        periodType: 'YEARLY',
        ...item,
      })),
    ];

    const trendRows = trendPeriods.flatMap((item: any) => [
      ...(item.byType ?? []).map((row: any) => ({
        periodType: item.periodType,
        period: item.period,
        caseType: row.caseType,
        breakdown: 'CASE_TYPE',
        category: row.caseType,
        count: row.count,
      })),
      ...(item.byOutcome ?? []).map((row: any) => ({
        periodType: item.periodType,
        period: item.period,
        caseType: row.caseType,
        breakdown: 'OUTCOME',
        category: row.outcome,
        count: row.count,
      })),
    ]);

    addSheet(
      'Trends',
      [
        { header: 'Period Type', key: 'periodType', width: 16 },
        { header: 'Period', key: 'period', width: 18 },
        { header: 'Case Type', key: 'caseType', width: 20 },
        { header: 'Breakdown', key: 'breakdown', width: 18 },
        { header: 'Category', key: 'category', width: 24 },
        { header: 'Cases', key: 'count', width: 14 },
      ],
      trendRows,
    );

    addSheet(
      'Contributing Factors',
      [
        { header: 'Factor Code', key: 'factorCode', width: 20 },
        { header: 'Factor', key: 'factorName', width: 48 },
        { header: 'Delay Level', key: 'delayLevel', width: 20 },
        { header: 'Cases', key: 'caseCount', width: 14 },
        { header: 'Reporter Selected', key: 'reporterSelectedCaseCount', width: 20 },
        { header: 'Chair Added', key: 'chairAddedCaseCount', width: 16 },
      ],
      (data.factors?.factors ?? []).map((row: any) => ({
        factorCode: row.factorCode,
        factorName: row.factorName,
        delayLevel: row.delayLevel,
        caseCount: row.caseCount,
        reporterSelectedCaseCount: row.reporterSelectedCaseCount,
        chairAddedCaseCount: row.chairAddedCaseCount,
      })),
    );

    addSheet(
      'Recommendations',
      [
        { header: 'Case Number', key: 'caseNumber', width: 24 },
        { header: 'Recommendation', key: 'recommendation', width: 55 },
        { header: 'Target Level', key: 'targetLevel', width: 20 },
        { header: 'Classification', key: 'classification', width: 20 },
        { header: 'Assignment Status', key: 'assignmentStatus', width: 24 },
        { header: 'Assigned At', key: 'assignedAt', width: 22 },
        { header: 'Accepted At', key: 'acceptedAt', width: 22 },
        { header: 'Due Date', key: 'dueDate', width: 18 },
        { header: 'Completion Status', key: 'completionStatus', width: 22 },
        { header: 'Reviewed At', key: 'reviewedAt', width: 22 },
        { header: 'Verified', key: 'verified', width: 14 },
      ],
      (data.recommendations?.assignments ?? []).map((row: any) => ({
        caseNumber: row.caseNumber,
        recommendation: row.recommendation,
        targetLevel: row.targetLevel,
        classification: row.classification,
        assignmentStatus: row.assignmentStatus,
        assignedAt: row.assignedAt,
        acceptedAt: row.acceptedAt,
        dueDate: row.dueDate,
        completionStatus: row.completion?.status ?? 'NO_SUBMISSION',
        reviewedAt: row.completion?.reviewedAt ?? '',
        verified: row.completion?.verified ? 'Yes' : 'No',
      })),
    );

    addSheet(
      'Escalations',
      [
        { header: 'Case Number', key: 'caseNumber', width: 24 },
        { header: 'Type', key: 'type', width: 20 },
        { header: 'Status', key: 'status', width: 18 },
        { header: 'Escalated At', key: 'escalatedAt', width: 22 },
        { header: 'Recommendation', key: 'recommendation', width: 48 },
        { header: 'Assignment Status', key: 'assignmentStatus', width: 24 },
        { header: 'Target Level', key: 'targetLevel', width: 20 },
        { header: 'Due Date', key: 'dueDate', width: 18 },
        { header: 'Resolved At', key: 'resolvedAt', width: 22 },
        { header: 'Resolution Reason', key: 'resolutionReason', width: 40 },
      ],
      (data.escalations?.escalations ?? []).map((row: any) => ({
        caseNumber: row.case?.caseNumber,
        type: row.type,
        status: row.status,
        escalatedAt: row.escalatedAt,
        recommendation: row.recommendation?.text,
        assignmentStatus: row.assignment?.status,
        targetLevel: row.assignment?.targetLevel,
        dueDate: row.assignment?.dueDate,
        resolvedAt: row.resolution?.resolvedAt ?? '',
        resolutionReason: row.resolution?.reason ?? '',
      })),
    );

    const performance = data.performance ?? {};
    const review = performance.reviewPerformance ?? {};
    const recommendation = performance.recommendationPerformance ?? {};

    addSheet(
      'Performance',
      [
        { header: 'Metric', key: 'metric', width: 42 },
        { header: 'Value', key: 'value', width: 22 },
      ],
      [
        { metric: 'Cases in scope', value: review.totalCases ?? 0 },
        { metric: 'Completed reviews', value: review.completedReviews ?? 0 },
        { metric: 'Pending reviews', value: review.pendingReviews ?? 0 },
        { metric: 'Average review turnaround (hours)', value: review.averageTurnaroundHours ?? '' },
        { metric: 'Reviews completed on time', value: review.onTimeReviews ?? 0 },
        { metric: 'Reviews completed late', value: review.lateReviews ?? 0 },
        { metric: 'Review timeliness rate (%)', value: review.timelinessRate ?? '' },
        { metric: 'Recommendation assignments', value: recommendation.totalAssignments ?? 0 },
        { metric: 'Accepted assignments', value: recommendation.acceptedAssignments ?? 0 },
        { metric: 'Acceptance rate (%)', value: recommendation.acceptanceRate ?? '' },
        { metric: 'Verified assignments', value: recommendation.verifiedAssignments ?? 0 },
        { metric: 'Verification rate (%)', value: recommendation.verificationRate ?? '' },
        { metric: 'Average acceptance (hours)', value: recommendation.averageAcceptanceHours ?? '' },
        { metric: 'Average verified completion (hours)', value: recommendation.averageVerifiedCompletionHours ?? '' },
        { metric: 'Overdue assignments', value: recommendation.overdueAssignments ?? 0 },
      ],
    );

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }
}
