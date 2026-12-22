import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import type PDFKit from 'pdfkit';

@Injectable()
export class PdfExportService {
  /**
   * MENTEE REPORT
   */
  async generateMenteeReportPdf(report: any): Promise<Buffer> {
    return this.createPdf('EmONC Mentee Training Report', (doc) => {
      this.writeSectionTitle(doc, 'Mentee Details');

      this.writeLine(doc, 'Name', report.mentee?.fullName);
      this.writeLine(doc, 'Email', report.mentee?.email);
      this.writeLine(doc, 'Phone', report.mentee?.phone);
      this.writeLine(doc, 'Status', report.mentee?.status);

      this.writeSectionTitle(doc, 'Training Summary');

      const summary = report.summary ?? {};

      this.writeLine(doc, 'Total modules', summary.totalModules);
      this.writeLine(doc, 'Completed modules', summary.completedModules);
      this.writeLine(doc, 'In-progress modules', summary.inProgressModules);
      this.writeLine(doc, 'Not-started modules', summary.notStartedModules);
      this.writeLine(doc, 'Average progress', this.formatPercentage(summary.averageProgressPercentage));
      this.writeLine(doc, 'Total assessment attempts', summary.totalAssessmentAttempts);
      this.writeLine(doc, 'Passed attempts', summary.passedAttempts);
      this.writeLine(doc, 'Failed attempts', summary.failedAttempts);

      this.writeSectionTitle(doc, 'Cohort Memberships');

      const memberships = this.asArray(report.cohortMemberships);

      if (memberships.length === 0) {
        this.writeLine(doc, 'Memberships', 'No cohort memberships found');
      }

      for (const membership of memberships) {
        this.writeLine(
          doc,
          'Cohort',
          membership.cohort?.name ?? membership.cohortName,
        );
        this.writeLine(doc, 'Status', membership.status);
        this.writeLine(doc, 'Joined', membership.joinedAt);
        this.writeLine(doc, 'Left', membership.leftAt);
        doc.moveDown(0.5);
      }

      this.writeSectionTitle(doc, 'Module Progress');

      const modules = this.asArray(report.modules);

      if (modules.length === 0) {
        this.writeLine(doc, 'Modules', 'No module progress found');
      }

      for (const module of modules) {
        this.ensureSpace(doc, 100);

        this.writeSubsectionTitle(
          doc,
          module.module?.title ??
            module.moduleTitle ??
            module.title ??
            'Training Module',
        );

        this.writeLine(doc, 'Status', module.status);
        this.writeLine(doc, 'Progress', this.formatPercentage(module.progress));
        this.writeLine(doc, 'Started', module.startedAt);
        this.writeLine(doc, 'Completed', module.completedAt);

        const sections = this.asArray(module.sections);

        for (const section of sections) {
          this.ensureSpace(doc, 75);

          this.writeLine(
            doc,
            'Section',
            section.section?.title ??
              section.sectionTitle ??
              section.title,
          );
          this.writeLine(doc, 'Section status', section.status);
          this.writeLine(
            doc,
            'Section progress',
            this.formatPercentage(section.progress),
          );

          const materials = this.asArray(section.materials);

          for (const material of materials) {
            this.writeLine(
              doc,
              'Learning material',
              material.material?.title ??
                material.materialTitle ??
                material.title,
            );
            this.writeLine(doc, 'Material status', material.status);
            this.writeLine(
              doc,
              'Completion',
              this.formatPercentage(material.progress),
            );
          }
        }

        const attempts = this.asArray(module.attempts);

        if (attempts.length > 0) {
          this.writeSubsectionTitle(doc, 'Assessment Attempts');

          for (const attempt of attempts) {
            this.ensureSpace(doc, 55);

            this.writeLine(doc, 'Assessment', attempt.assessment?.title);
            this.writeLine(doc, 'Attempt number', attempt.attemptNumber);
            this.writeLine(doc, 'Score', attempt.score);
            this.writeLine(doc, 'Pass mark', attempt.passMark);
            this.writeLine(doc, 'Result', attempt.status);
            this.writeLine(doc, 'Submitted', attempt.submittedAt);
          }
        }

        doc.moveDown(0.7);
      }
    });
  }

  /**
   * MENTOR REPORTS
   */
  async generateMentorReportsPdf(reports: unknown): Promise<Buffer> {
    return this.generateStructuredReportPdf(
      'EmONC Mentor Cohort Reports',
      reports,
    );
  }

  async generateMentorReportPdf(report: unknown): Promise<Buffer> {
    return this.generateStructuredReportPdf(
      'EmONC Mentor Cohort Report',
      report,
    );
  }

  /**
   * COUNTY REPORT
   */
  async generateCountyReportPdf(report: unknown): Promise<Buffer> {
    return this.generateStructuredReportPdf(
      'EmONC County Report',
      report,
    );
  }

  /**
   * PROGRAM LEAD REPORT
   */
  async generateProgramLeadReportPdf(report: unknown): Promise<Buffer> {
    return this.generateStructuredReportPdf(
      'EmONC Program Lead Report',
      report,
    );
  }

  /**
   * FEEDBACK AND CHALLENGES REPORT
   */
  async generateFeedbackChallengesReportPdf(
    report: unknown,
  ): Promise<Buffer> {
    return this.generateStructuredReportPdf(
      'EmONC Feedback and Challenges Report',
      report,
    );
  }

  /**
   * Creates a PDF and returns its contents as a Buffer.
   */
  private createPdf(
    title: string,
    render: (doc: PDFKit.PDFDocument) => void,
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 45,
        bufferPages: true,
        info: {
          Title: title,
          Author: 'EmONC Reporting System',
        },
      });

      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
      });

      doc.on('end', () => {
        resolve(Buffer.concat(chunks));
      });

      doc.on('error', (error: Error) => {
        reject(error);
      });

      try {
        this.writeDocumentTitle(doc, title);
        render(doc);
        this.addFooter(doc);
        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Renders structured reports while preserving nested report information.
   */
  private generateStructuredReportPdf(
    title: string,
    report: unknown,
  ): Promise<Buffer> {
    return this.createPdf(title, (doc) => {
      this.renderValue(doc, report, 0);
    });
  }

  private renderValue(
    doc: PDFKit.PDFDocument,
    value: unknown,
    depth: number,
    label?: string,
  ): void {
    if (this.isExcludedKey(label)) {
      return;
    }

    if (value === null || value === undefined) {
      if (label) {
        this.writeLine(doc, this.formatLabel(label), 'N/A');
      }
      return;
    }

    if (Array.isArray(value)) {
      if (label) {
        this.writeSectionTitle(doc, this.formatLabel(label));
      }

      if (value.length === 0) {
        this.writeLine(doc, 'Records', 'No records found');
        return;
      }

      value.forEach((item, index) => {
        this.ensureSpace(doc, 55);

        if (this.isObject(item)) {
          this.writeSubsectionTitle(doc, `Record ${index + 1}`);
          this.renderValue(doc, item, depth + 1);
        } else {
          this.writeLine(doc, `Record ${index + 1}`, item);
        }
      });

      return;
    }

    if (this.isObject(value)) {
      const entries = Object.entries(value);

      for (const [key, nestedValue] of entries) {
        if (this.isExcludedKey(key)) {
          continue;
        }

        if (
          nestedValue !== null &&
          typeof nestedValue === 'object'
        ) {
          this.ensureSpace(doc, 60);
          this.renderValue(doc, nestedValue, depth + 1, key);
        } else {
          this.writeLine(
            doc,
            this.formatLabel(key),
            nestedValue,
          );
        }
      }

      return;
    }

    if (label) {
      this.writeLine(doc, this.formatLabel(label), value);
    }
  }

  /**
   * Shared PDF formatting helpers.
   */
  private writeDocumentTitle(
    doc: PDFKit.PDFDocument,
    title: string,
  ): void {
    doc
      .font('Helvetica-Bold')
      .fontSize(17)
      .text(title, { align: 'center' });

    doc.moveDown(0.4);

    doc
      .font('Helvetica')
      .fontSize(9)
      .text(`Generated: ${new Date().toLocaleString()}`, {
        align: 'center',
      });

    doc.moveDown(1.2);
  }

  private writeSectionTitle(
    doc: PDFKit.PDFDocument,
    title: string,
  ): void {
    this.ensureSpace(doc, 65);

    doc
      .font('Helvetica-Bold')
      .fontSize(12)
      .text(title);

    doc.moveDown(0.4);

    doc
      .moveTo(45, doc.y)
      .lineTo(doc.page.width - 45, doc.y)
      .stroke();

    doc.moveDown(0.5);
  }

  private writeSubsectionTitle(
    doc: PDFKit.PDFDocument,
    title: string,
  ): void {
    this.ensureSpace(doc, 45);

    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .text(title);

    doc.moveDown(0.3);
  }

  /**
   * IMPORTANT:
   * All calls use this.writeLine(doc, label, value).
   * Do not declare another local writeLine function.
   */
  private writeLine(
    doc: PDFKit.PDFDocument,
    label: string,
    value: unknown,
  ): void {
    this.ensureSpace(doc, 25);

    const formattedValue = this.formatValue(value);

    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(`${label}: `, {
        continued: true,
      });

    doc
      .font('Helvetica')
      .fontSize(9)
      .text(formattedValue);

    doc.moveDown(0.15);
  }

  private ensureSpace(
    doc: PDFKit.PDFDocument,
    height = 70,
  ): void {
    if (doc.y + height > doc.page.height - 65) {
      doc.addPage();
    }
  }

  private addFooter(doc: PDFKit.PDFDocument): void {
    const range = doc.bufferedPageRange();

    for (
      let pageIndex = range.start;
      pageIndex < range.start + range.count;
      pageIndex++
    ) {
      doc.switchToPage(pageIndex);

      const footerY = doc.page.height - 35;

      doc
        .font('Helvetica')
        .fontSize(8)
        .text(
          `EmONC Reporting System | Page ${pageIndex + 1} of ${range.count}`,
          45,
          footerY,
          {
            width: doc.page.width - 90,
            align: 'center',
          },
        );
    }
  }

  private formatValue(value: unknown): string {
    if (value === null || value === undefined || value === '') {
      return 'N/A';
    }

    if (value instanceof Date) {
      return value.toLocaleString();
    }

    if (typeof value === 'boolean') {
      return value ? 'Yes' : 'No';
    }

    if (typeof value === 'object') {
      return JSON.stringify(value);
    }

    return String(value);
  }

  private formatPercentage(value: unknown): string {
    if (value === null || value === undefined || value === '') {
      return 'N/A';
    }

    const numericValue = Number(value);

    if (!Number.isFinite(numericValue)) {
      return String(value);
    }

    return `${numericValue.toFixed(2)}%`;
  }

  private formatLabel(value: string): string {
    return value
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/[_-]/g, ' ')
      .replace(/\b\w/g, (character) => character.toUpperCase());
  }

  private isExcludedKey(key?: string): boolean {
    if (!key) {
      return false;
    }

    const normalized = key.toLowerCase();

    return (
      normalized.includes('answer') ||
      normalized.includes('certificate') ||
      normalized.includes('certification')
    );
  }

  private isObject(value: unknown): value is Record<string, unknown> {
    return (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      !(value instanceof Date)
    );
  }

  private asArray(value: unknown): any[] {
    return Array.isArray(value) ? value : [];
  }
}