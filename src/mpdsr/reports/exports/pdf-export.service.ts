import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';

type ReportData = Record<string, any>;

@Injectable()
export class PdfExportService {
  async export(data: ReportData): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const document = new PDFDocument({
        size: 'A4',
        layout: 'landscape',
        margin: 36,
        bufferPages: true,
        info: {
          Title: 'MPDSR Reports',
          Author: 'MPDSR',
        },
      });

      const chunks: Buffer[] = [];
      document.on('data', (chunk: Buffer) => chunks.push(chunk));
      document.on('end', () => resolve(Buffer.concat(chunks)));
      document.on('error', reject);

      const writeSection = (title: string) => {
        document.addPage();
        document.fontSize(15).font('Helvetica-Bold').text(title);
        document.moveDown(0.6);
        document.fontSize(9).font('Helvetica');
      };

      const writeRows = (
        rows: unknown[][],
        headers: string[],
      ) => {
        const allRows = [headers, ...rows];
        const columnWidth =
          (document.page.width - document.page.margins.left - document.page.margins.right) /
          headers.length;

        for (const row of allRows) {
          const values = row.map((value) =>
            value === null || value === undefined ? '' : String(value),
          );

          const height = Math.max(
            18,
            ...values.map((value) =>
              document.heightOfString(value, { width: columnWidth - 8 }) + 8,
            ),
          );

          if (document.y + height > document.page.height - document.page.margins.bottom) {
            document.addPage();

            if (row !== headers) {
              const headerHeight = Math.max(
                18,
                ...headers.map((header) =>
                  document.heightOfString(header, { width: columnWidth - 8 }) + 8,
                ),
              );
              const headerY = document.y;

              headers.forEach((header, index) => {
                const x = document.page.margins.left + index * columnWidth;
                document.font('Helvetica-Bold').text(header, x + 4, headerY + 4, {
                  width: columnWidth - 8,
                  height: headerHeight - 8,
                });
              });

              document.y = headerY + headerHeight;
              document.moveTo(document.page.margins.left, document.y)
                .lineTo(
                  document.page.width - document.page.margins.right,
                  document.y,
                )
                .strokeColor('#CCCCCC')
                .stroke();
            }
          }

          const startY = document.y;
          values.forEach((value, index) => {
            const x = document.page.margins.left + index * columnWidth;
            document.font(row === headers ? 'Helvetica-Bold' : 'Helvetica');
            document.text(value, x + 4, startY + 4, {
              width: columnWidth - 8,
              height: height - 8,
            });
          });
          document.y = startY + height;
          document.moveTo(
            document.page.margins.left,
            document.y,
          ).lineTo(
            document.page.width - document.page.margins.right,
            document.y,
          ).strokeColor('#CCCCCC').stroke();
        }
      };

      const overview = data.overview ?? {};
      document.fontSize(20).font('Helvetica-Bold').text('MPDSR Reports');
      document.moveDown(0.3);
      const generatedAt = data.generatedAt
        ? new Date(data.generatedAt).toISOString()
        : new Date().toISOString();

      document.fontSize(9).font('Helvetica').text(
        `Generated: ${generatedAt}`,
      );
      document.moveDown();
      writeRows(
        [
          ['Total cases', overview.totalCases ?? 0],
          ['Maternal deaths', overview.maternalDeaths ?? 0],
          ['Perinatal deaths', overview.perinatalDeaths ?? 0],
          ['Near misses', overview.nearMisses ?? 0],
        ],
        ['Overview Metric', 'Value'],
      );

      writeSection('Case Register');
      writeRows(
        (data.cases ?? []).map((item: any) => {
          const finalCause =
            item.maternalDetails?.finalCause ??
            item.perinatalDetails?.finalCause;

          return [
            item.caseNumber,
            item.caseType,
            item.status,
            item.reportingSetting,
            item.notificationDate,
            item.facility?.name ?? item.responsibleFacility?.name ?? '',
            item.facility?.mflCode ?? item.responsibleFacility?.mflCode ?? '',
            item.communityUnit?.name ?? '',
            item.perinatalDetails?.birthOutcome ?? '',
            finalCause?.code ?? '',
            finalCause?.description ?? '',
          ];
        }),
        [
          'Case Number',
          'Type',
          'Status',
          'Setting',
          'Notified',
          'Facility',
          'MFL Code',
          'Community Unit',
          'Birth Outcome',
          'ICD-11 Code',
          'Final Cause',
        ],
      );

      const causes = data.causes ?? {};
      writeSection('Causes of Death - Final Confirmed Causes');
      writeRows(
        [
          ...(causes.maternal ?? []).map((row: any) => [
            'Maternal',
            row.code,
            row.description,
            row.count,
          ]),
          ...(causes.perinatal ?? []).map((row: any) => [
            'Perinatal',
            row.code,
            row.description,
            row.count,
          ]),
        ],
        ['Group', 'ICD-11 Code', 'Final Cause', 'Cases'],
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

      writeSection('Case Trends');
      writeRows(
        trendPeriods.flatMap((item: any) => [
          ...(item.byType ?? []).map((row: any) => [
            item.periodType,
            item.period,
            row.caseType,
            'CASE_TYPE',
            row.caseType,
            row.count,
          ]),
          ...(item.byOutcome ?? []).map((row: any) => [
            item.periodType,
            item.period,
            row.caseType,
            'OUTCOME',
            row.outcome,
            row.count,
          ]),
        ]),
        ['Period Type', 'Period', 'Case Type', 'Breakdown', 'Category', 'Cases'],
      );

      writeSection('Contributing Factors');
      writeRows(
        (data.factors?.factors ?? []).map((row: any) => [
          row.factorCode,
          row.factorName,
          row.delayLevel,
          row.caseCount,
        ]),
        ['Code', 'Factor', 'Delay Level', 'Cases'],
      );

      writeSection('Recommendations');
      writeRows(
        (data.recommendations?.assignments ?? []).map((row: any) => [
          row.caseNumber,
          row.recommendation,
          row.targetLevel,
          row.assignmentStatus,
          row.completion?.status ?? 'NO_SUBMISSION',
          row.dueDate,
        ]),
        ['Case', 'Recommendation', 'Target', 'Assignment Status', 'Completion', 'Due Date'],
      );

      writeSection('Escalations');
      writeRows(
        (data.escalations?.escalations ?? []).map((row: any) => [
          row.case?.caseNumber,
          row.type,
          row.status,
          row.escalatedAt,
          row.assignment?.targetLevel,
          row.assignment?.dueDate,
        ]),
        ['Case', 'Type', 'Status', 'Escalated At', 'Target', 'Due Date'],
      );

      const performance = data.performance ?? {};
      const review = performance.reviewPerformance ?? {};
      const recommendation = performance.recommendationPerformance ?? {};
      writeSection('Performance Summary');
      writeRows(
        [
          ['Cases in scope', review.totalCases ?? 0],
          ['Completed reviews', review.completedReviews ?? 0],
          ['Pending reviews', review.pendingReviews ?? 0],
          ['Average review turnaround (hours)', review.averageTurnaroundHours ?? 'N/A'],
          ['Reviews on time', review.onTimeReviews ?? 0],
          ['Reviews late', review.lateReviews ?? 0],
          ['Review timeliness rate (%)', review.timelinessRate ?? 'N/A'],
          ['Recommendation assignments', recommendation.totalAssignments ?? 0],
          ['Accepted assignments', recommendation.acceptedAssignments ?? 0],
          ['Acceptance rate (%)', recommendation.acceptanceRate ?? 'N/A'],
          ['Verified assignments', recommendation.verifiedAssignments ?? 0],
          ['Verification rate (%)', recommendation.verificationRate ?? 'N/A'],
          ['Overdue assignments', recommendation.overdueAssignments ?? 0],
        ],
        ['Metric', 'Value'],
      );

      document.end();
    });
  }
}
