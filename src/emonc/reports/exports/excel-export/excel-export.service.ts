
import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';

type ReportRecord = Record<string, unknown>;

@Injectable()
export class ExcelExportService {
  // =====================================================
  // MENTOR EXPORT
  // =====================================================

  async generateMentorReportsExcel(
    reports: unknown[],
  ): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();

    workbook.creator = 'RMNCAH EmONC System';
    workbook.subject = 'Mentor Cohort Reports';
    workbook.title = 'EmONC Mentor Reports';
    workbook.created = new Date();

    const cohortSheet = workbook.addWorksheet('Cohort Summary');
    const menteeSheet = workbook.addWorksheet('Mentee Performance');
    const moduleSheet = workbook.addWorksheet('Module Progress');
    const assessmentSheet = workbook.addWorksheet('Assessment Attempts');

    this.configureSheet(cohortSheet, [
      { header: 'Cohort', key: 'cohort', width: 25 },
      { header: 'Facility', key: 'facility', width: 30 },
      { header: 'Status', key: 'status', width: 18 },
      { header: 'Start Date', key: 'startDate', width: 18 },
      { header: 'End Date', key: 'endDate', width: 18 },
      { header: 'Total Mentees', key: 'mentees', width: 16 },
      { header: 'Active Mentees', key: 'active', width: 16 },
      { header: 'Completed Mentees', key: 'completed', width: 19 },
      { header: 'Total Modules', key: 'modules', width: 16 },
    ]);

    this.configureSheet(menteeSheet, [
      { header: 'Cohort', key: 'cohort', width: 25 },
      { header: 'Mentee', key: 'mentee', width: 30 },
      { header: 'Email', key: 'email', width: 30 },
      { header: 'Membership Status', key: 'membershipStatus', width: 20 },
      { header: 'Modules Completed', key: 'completed', width: 20 },
      { header: 'Total Modules', key: 'total', width: 16 },
      { header: 'Progress (%)', key: 'progress', width: 16 },
      { header: 'Assessment Attempts', key: 'attempts', width: 20 },
      { header: 'Passed Assessments', key: 'passed', width: 20 },
    ]);

    this.configureSheet(moduleSheet, [
      { header: 'Cohort', key: 'cohort', width: 25 },
      { header: 'Mentee', key: 'mentee', width: 30 },
      { header: 'Module', key: 'module', width: 35 },
      { header: 'Progress (%)', key: 'progress', width: 16 },
      { header: 'Status', key: 'status', width: 18 },
      { header: 'Started At', key: 'startedAt', width: 22 },
      { header: 'Completed At', key: 'completedAt', width: 22 },
    ]);

    this.configureSheet(assessmentSheet, [
      { header: 'Cohort', key: 'cohort', width: 25 },
      { header: 'Mentee', key: 'mentee', width: 30 },
      { header: 'Module', key: 'module', width: 35 },
      { header: 'Assessment', key: 'assessment', width: 35 },
      { header: 'Assessment Type', key: 'type', width: 20 },
      { header: 'Attempt Number', key: 'attempt', width: 16 },
      { header: 'Score', key: 'score', width: 12 },
      { header: 'Pass Mark', key: 'passMark', width: 12 },
      { header: 'Result', key: 'result', width: 16 },
      { header: 'Started At', key: 'startedAt', width: 22 },
      { header: 'Submitted At', key: 'submittedAt', width: 22 },
    ]);

    for (const reportValue of reports) {
      const report = this.asRecord(reportValue);
      const cohort = this.asRecord(report['cohort']);
      const facility = this.asRecord(report['facility']);
      const summary = this.asRecord(report['summary']);

      const cohortName = this.stringValue(
        cohort['name'] ?? cohort['title'],
      );

      cohortSheet.addRow({
        cohort: cohortName,
        facility: this.stringValue(facility['name']),
        status: this.stringValue(cohort['status']),
        startDate: this.dateValue(cohort['startDate']),
        endDate: this.dateValue(cohort['endDate']),
        mentees: this.numberValue(summary['totalMentees']),
        active: this.numberValue(summary['activeMentees']),
        completed: this.numberValue(summary['completedMentees']),
        modules: this.numberValue(summary['totalModules']),
      });

      for (const menteeValue of this.arrayValue(report['mentees'])) {
        const mentee = this.asRecord(menteeValue);
        const membership = this.asRecord(mentee['membership']);
        const menteeSummary = this.asRecord(mentee['summary']);

        const user = mentee;
        const menteeName = this.getPersonName(user);

        const modules = this.arrayValue(mentee['modules']);
        const attempts = modules.flatMap((moduleValue) => {
          const module = this.asRecord(moduleValue);
          return this.arrayValue(module['assessments']);
        });

        const passedAttempts = attempts.filter((attemptValue) => {
          const attempt = this.asRecord(attemptValue);
          return (
            this.stringValue(attempt['status']).toUpperCase() ===
            'PASSED'
          );
        });

        menteeSheet.addRow({
          cohort: cohortName,
          mentee: menteeName,
          email: this.stringValue(user['email']),
          membershipStatus: this.stringValue(membership['status']),
          completed: this.numberValue(menteeSummary['completedModules']),
          total: this.numberValue(menteeSummary['totalModules']),
          progress: this.numberValue(
            menteeSummary['averageProgressPercentage'],
          ),
          attempts: attempts.length,
          passed: passedAttempts.length,
        });

        for (const moduleValue of modules) {
          const moduleProgress = this.asRecord(moduleValue);
          const module = this.asRecord(moduleProgress['module']);

          moduleSheet.addRow({
            cohort: cohortName,
            mentee: menteeName,
            module: this.stringValue(
              module['title'] ?? module['name'],
            ),
            progress: this.numberValue(
              moduleProgress['progressPercentage'],
            ),
            status: this.stringValue(moduleProgress['status']),
            startedAt: this.dateValue(moduleProgress['startedAt']),
            completedAt: this.dateValue(moduleProgress['completedAt']),
          });

          for (const attemptValue of this.arrayValue(
            moduleProgress['assessments'],
          )) {
            const attempt = this.asRecord(attemptValue);

            assessmentSheet.addRow({
              cohort: cohortName,
              mentee: menteeName,
              module: this.stringValue(
                module['title'] ?? module['name'],
              ),
              assessment: this.stringValue(
                attempt['title'] ?? attempt['name'],
              ),
              type: this.stringValue(attempt['type']),
              attempt: this.numberValue(attempt['attemptNumber']),
              score: this.numberValue(attempt['score']),
              passMark: this.numberValue(attempt['passMark']),
              result: this.stringValue(attempt['status']),
              startedAt: this.dateValue(attempt['startedAt']),
              submittedAt: this.dateValue(attempt['submittedAt']),
            });
          }
        }
      }
    }

    this.formatWorkbook(workbook);

    const output = await workbook.xlsx.writeBuffer();
    return Buffer.from(output);
  }

  // =====================================================
  // COUNTY EXPORT - SIX WORKSHEETS
  // =====================================================

  async generateCountyReportsExcel(
    reportValue: unknown,
  ): Promise<Buffer> {
    const report = this.asRecord(reportValue);
    const county = this.asRecord(report['county']);
    const summary = this.asRecord(report['summary']);

    const facilities = this.arrayValue(report['facilities']);
    const mentors = this.arrayValue(report['mentors']);
    const mentees = this.arrayValue(report['mentees']);

    const workbook = new ExcelJS.Workbook();

    workbook.creator = 'RMNCAH EmONC System';
    workbook.subject = 'County EmONC Performance Report';
    workbook.title = 'EmONC County Report';
    workbook.created = new Date();

    // 1. COUNTY DASHBOARD

    const dashboard = workbook.addWorksheet('County Dashboard');

    dashboard.columns = [
      { header: 'Metric', key: 'metric', width: 38 },
      { header: 'Value', key: 'value', width: 25 },
    ];

    dashboard.addRow({
      metric: 'County',
      value: this.stringValue(county['name']),
    });

    dashboard.addRow({
      metric: 'County Code',
      value: this.stringValue(county['code']),
    });

    dashboard.addRow({
      metric: 'Report Generated',
      value: this.dateValue(report['generatedAt']),
    });

    dashboard.addRow({});

    const dashboardMetrics: [string, unknown][] = [
      ['Total Cohorts', summary['totalCohorts']],
      ['Active Cohorts', summary['activeCohorts']],
      ['Completed Cohorts', summary['completedCohorts']],
      ['Facilities Represented in Cohorts', summary['totalFacilities']],
      ['Active Facilities Represented in Cohorts', summary['activeFacilities']],
      ['Total Mentors', summary['totalMentors']],
      ['Total Mentees', summary['totalMentees']],
      ['Active Mentees', summary['activeMentees']],
      ['Completed Mentees', summary['completedMentees']],
      ['Total Module Progress Records', summary['totalModules']],
      ['Completed Modules', summary['completedModules']],
      ['Modules In Progress', summary['inProgressModules']],
      ['Modules Not Started', summary['notStartedModules']],
      ['Average Progress (%)', summary['averageProgressPercentage']],
      ['Total Assessment Attempts', summary['totalAssessmentAttempts']],
      ['Passed Assessment Attempts', summary['passedAttempts']],
      ['Failed Assessment Attempts', summary['failedAttempts']],
    ];

    for (const [metric, value] of dashboardMetrics) {
      dashboard.addRow({
        metric,
        value: this.numberValue(value),
      });
    }

    dashboard.addRow({});
    dashboard.addRow({
      metric: 'Facility Performance',
      value: 'Average Progress (%)',
    });

    for (const facilityValue of facilities) {
      const item = this.asRecord(facilityValue);
      const facility = this.asRecord(item['facility']);

      dashboard.addRow({
        metric: this.stringValue(facility['name']),
        value: this.numberValue(item['averageProgressPercentage']),
      });
    }

    // 2. FACILITY PERFORMANCE

    const facilitySheet = workbook.addWorksheet('Facility Performance');

    this.configureSheet(facilitySheet, [
      { header: 'Facility', key: 'facility', width: 30 },
      { header: 'MFL Code', key: 'mflCode', width: 16 },
      { header: 'Facility Level', key: 'level', width: 18 },
      { header: 'Active', key: 'active', width: 14 },
      { header: 'Total Cohorts', key: 'cohorts', width: 16 },
      { header: 'Active Cohorts', key: 'activeCohorts', width: 16 },
      { header: 'Completed Cohorts', key: 'completedCohorts', width: 19 },
      { header: 'Total Mentees', key: 'mentees', width: 16 },
      { header: 'Active Mentees', key: 'activeMentees', width: 16 },
      { header: 'Completed Mentees', key: 'completedMentees', width: 19 },
      { header: 'Average Progress (%)', key: 'progress', width: 22 },
      { header: 'Assessment Attempts', key: 'attempts', width: 20 },
      { header: 'Passed Attempts', key: 'passed', width: 17 },
      { header: 'Failed Attempts', key: 'failed', width: 17 },
    ]);

    for (const facilityValue of facilities) {
      const item = this.asRecord(facilityValue);
      const facility = this.asRecord(item['facility']);

      facilitySheet.addRow({
        facility: this.stringValue(facility['name']),
        mflCode: this.stringValue(facility['mflCode']),
        level: this.stringValue(facility['level']),
        active: facility['isActive'] === true ? 'Yes' : 'No',
        cohorts: this.numberValue(item['totalCohorts']),
        activeCohorts: this.numberValue(item['activeCohorts']),
        completedCohorts: this.numberValue(item['completedCohorts']),
        mentees: this.numberValue(item['totalMentees']),
        activeMentees: this.numberValue(item['activeMentees']),
        completedMentees: this.numberValue(item['completedMentees']),
        progress: this.numberValue(item['averageProgressPercentage']),
        attempts: this.numberValue(item['totalAssessmentAttempts']),
        passed: this.numberValue(item['passedAttempts']),
        failed: this.numberValue(item['failedAttempts']),
      });
    }

    // 3. MENTOR PERFORMANCE

    const mentorSheet = workbook.addWorksheet('Mentor Performance');

    this.configureSheet(mentorSheet, [
      { header: 'Mentor', key: 'mentor', width: 30 },
      { header: 'Email', key: 'email', width: 32 },
      { header: 'Total Cohorts', key: 'cohorts', width: 16 },
      { header: 'Active Cohorts', key: 'activeCohorts', width: 16 },
      { header: 'Completed Cohorts', key: 'completedCohorts', width: 19 },
      { header: 'Total Mentees', key: 'mentees', width: 16 },
      { header: 'Active Mentees', key: 'activeMentees', width: 16 },
      { header: 'Completed Mentees', key: 'completedMentees', width: 19 },
      { header: 'Assessment Attempts', key: 'attempts', width: 20 },
      { header: 'Passed Attempts', key: 'passed', width: 17 },
      { header: 'Failed Attempts', key: 'failed', width: 17 },
    ]);

    for (const mentorValue of mentors) {
      const item = this.asRecord(mentorValue);
      const mentor = this.asRecord(item['mentor']);

      mentorSheet.addRow({
        mentor: this.getPersonName(mentor),
        email: this.stringValue(mentor['email']),
        cohorts: this.numberValue(item['totalCohorts']),
        activeCohorts: this.numberValue(item['activeCohorts']),
        completedCohorts: this.numberValue(item['completedCohorts']),
        mentees: this.numberValue(item['totalMentees']),
        activeMentees: this.numberValue(item['activeMentees']),
        completedMentees: this.numberValue(item['completedMentees']),
        attempts: this.numberValue(item['totalAssessmentAttempts']),
        passed: this.numberValue(item['passedAttempts']),
        failed: this.numberValue(item['failedAttempts']),
      });
    }

    // 4. MENTEE PERFORMANCE

    const menteeSheet = workbook.addWorksheet('Mentee Performance');

    this.configureSheet(menteeSheet, [
      { header: 'Mentee', key: 'mentee', width: 30 },
      { header: 'Email', key: 'email', width: 32 },
      { header: 'Phone', key: 'phone', width: 20 },
      { header: 'Facility', key: 'facility', width: 30 },
      { header: 'Cohort', key: 'cohort', width: 25 },
      { header: 'Membership Status', key: 'membershipStatus', width: 20 },
      { header: 'Modules Completed', key: 'completed', width: 19 },
      { header: 'Total Modules', key: 'total', width: 16 },
      { header: 'Average Progress (%)', key: 'progress', width: 22 },
      { header: 'Assessment Attempts', key: 'attempts', width: 20 },
      { header: 'Passed Attempts', key: 'passed', width: 17 },
      { header: 'Failed Attempts', key: 'failed', width: 17 },
    ]);

    // 5. MODULE PROGRESS

    const moduleSheet = workbook.addWorksheet('Module Progress');

    this.configureSheet(moduleSheet, [
      { header: 'Facility', key: 'facility', width: 30 },
      { header: 'Cohort', key: 'cohort', width: 25 },
      { header: 'Mentee', key: 'mentee', width: 30 },
      { header: 'Module', key: 'module', width: 35 },
      { header: 'Progress (%)', key: 'progress', width: 16 },
      { header: 'Status', key: 'status', width: 18 },
      { header: 'Started At', key: 'startedAt', width: 22 },
      { header: 'Completed At', key: 'completedAt', width: 22 },
    ]);

    // 6. ASSESSMENT PERFORMANCE

    const assessmentSheet = workbook.addWorksheet('Assessment Performance');

    this.configureSheet(assessmentSheet, [
      { header: 'Facility', key: 'facility', width: 30 },
      { header: 'Cohort', key: 'cohort', width: 25 },
      { header: 'Mentee', key: 'mentee', width: 30 },
      { header: 'Module', key: 'module', width: 35 },
      { header: 'Assessment', key: 'assessment', width: 35 },
      { header: 'Assessment Type', key: 'type', width: 20 },
      { header: 'Attempt Number', key: 'attempt', width: 16 },
      { header: 'Score', key: 'score', width: 12 },
      { header: 'Pass Mark', key: 'passMark', width: 12 },
      { header: 'Result', key: 'result', width: 16 },
      { header: 'Started At', key: 'startedAt', width: 22 },
      { header: 'Submitted At', key: 'submittedAt', width: 22 },
    ]);

    for (const menteeValue of mentees) {
      const mentee = this.asRecord(menteeValue);
      const membership = this.asRecord(mentee['membership']);
      const menteeSummary = this.asRecord(mentee['summary']);
      const cohort = this.asRecord(mentee['cohort']);
      const facility = this.asRecord(mentee['facility']);

      const menteeName = this.getPersonName(mentee);
      const cohortName = this.stringValue(cohort['name']);
      const facilityName = this.stringValue(facility['name']);

      const modules = this.arrayValue(mentee['modules']);

      const attempts = modules.flatMap((moduleValue) => {
        const moduleProgress = this.asRecord(moduleValue);
        return this.arrayValue(moduleProgress['assessments']);
      });

      const passedAttempts = attempts.filter((attemptValue) => {
        const attempt = this.asRecord(attemptValue);
        return (
          this.stringValue(attempt['status']).toUpperCase() === 'PASSED'
        );
      });

      const failedAttempts = attempts.filter((attemptValue) => {
        const attempt = this.asRecord(attemptValue);
        return (
          this.stringValue(attempt['status']).toUpperCase() === 'FAILED'
        );
      });

      menteeSheet.addRow({
        mentee: menteeName,
        email: this.stringValue(mentee['email']),
        phone: this.stringValue(mentee['phoneNumber']),
        facility: facilityName,
        cohort: cohortName,
        membershipStatus: this.stringValue(membership['status']),
        completed: this.numberValue(menteeSummary['completedModules']),
        total: this.numberValue(menteeSummary['totalModules']),
        progress: this.numberValue(
          menteeSummary['averageProgressPercentage'],
        ),
        attempts: attempts.length,
        passed: passedAttempts.length,
        failed: failedAttempts.length,
      });

      for (const moduleValue of modules) {
        const moduleProgress = this.asRecord(moduleValue);
        const module = this.asRecord(moduleProgress['module']);

        const moduleName = this.stringValue(
          module['title'] ?? module['name'],
        );

        moduleSheet.addRow({
          facility: facilityName,
          cohort: cohortName,
          mentee: menteeName,
          module: moduleName,
          progress: this.numberValue(moduleProgress['progressPercentage']),
          status: this.stringValue(moduleProgress['status']),
          startedAt: this.dateValue(moduleProgress['startedAt']),
          completedAt: this.dateValue(moduleProgress['completedAt']),
        });

        for (const attemptValue of this.arrayValue(
          moduleProgress['assessments'],
        )) {
          const attempt = this.asRecord(attemptValue);

          assessmentSheet.addRow({
            facility: facilityName,
            cohort: cohortName,
            mentee: menteeName,
            module: moduleName,
            assessment: this.stringValue(
              attempt['title'] ?? attempt['name'],
            ),
            type: this.stringValue(attempt['type']),
            attempt: this.numberValue(attempt['attemptNumber']),
            score: this.numberValue(attempt['score']),
            passMark: this.numberValue(attempt['passMark']),
            result: this.stringValue(attempt['status']),
            startedAt: this.dateValue(attempt['startedAt']),
            submittedAt: this.dateValue(attempt['submittedAt']),
          });
        }
      }
    }

    this.formatWorkbook(workbook);

    const output = await workbook.xlsx.writeBuffer();
    return Buffer.from(output);
  }

  // =====================================================
  // PROGRAM LEAD EXPORT - SIX WORKSHEETS
  // =====================================================

  async generateProgramLeadReportsExcel(
    reportValue: unknown,
  ): Promise<Buffer> {
    const report = this.asRecord(reportValue);
    const summary = this.asRecord(report['summary']);

    const counties = this.arrayValue(report['counties']);
    const facilities = this.arrayValue(report['facilities']);
    const mentors = this.arrayValue(report['mentors']);
    const mentees = this.arrayValue(report['mentees']);
    const modules = this.arrayValue(report['modules']);

    const workbook = new ExcelJS.Workbook();

    workbook.creator = 'RMNCAH EmONC System';
    workbook.subject = 'Programme-wide EmONC Performance Report';
    workbook.title = 'EmONC Programme Report';
    workbook.created = new Date();

    // 1. PROGRAMME DASHBOARD

    const dashboard = workbook.addWorksheet('Programme Dashboard');

    dashboard.columns = [
      { header: 'Metric', key: 'metric', width: 42 },
      { header: 'Value', key: 'value', width: 25 },
    ];

    dashboard.addRow({
      metric: 'Report Generated',
      value: this.dateValue(report['generatedAt']),
    });

    dashboard.addRow({});

    const dashboardMetrics: [string, unknown][] = [
      ['Total Counties', summary['totalCounties']],
      ['Total Facilities', summary['totalFacilities']],
      ['Total Cohorts', summary['totalCohorts']],
      ['Total Mentors', summary['totalMentors']],
      ['Total Mentees', summary['totalMentees']],
      ['Active Mentees', summary['activeMentees']],
      ['Completed Mentees', summary['completedMentees']],
      ['Total Mentee Memberships', summary['totalMenteeMemberships']],
      ['Total Module Progress Records', summary['totalModules']],
      ['Completed Modules', summary['completedModules']],
      ['Total Assessment Attempts', summary['totalAssessmentAttempts']],
      ['Passed Assessment Attempts', summary['passedAttempts']],
      ['Failed Assessment Attempts', summary['failedAttempts']],
      ['Average Progress (%)', summary['averageProgressPercentage']],
    ];

    for (const [metric, value] of dashboardMetrics) {
      dashboard.addRow({
        metric,
        value: this.numberValue(value),
      });
    }

    // 2. COUNTY PERFORMANCE

    const countySheet = workbook.addWorksheet('County Performance');

    this.configureSheet(countySheet, [
      { header: 'County', key: 'county', width: 28 },
      { header: 'County Code', key: 'code', width: 16 },
      { header: 'Total Facilities', key: 'facilities', width: 18 },
      { header: 'Total Cohorts', key: 'cohorts', width: 16 },
      { header: 'Total Mentors', key: 'mentors', width: 16 },
      { header: 'Mentee Memberships', key: 'memberships', width: 21 },
      { header: 'Active Mentees', key: 'activeMentees', width: 17 },
      { header: 'Completed Mentees', key: 'completedMentees', width: 20 },
      { header: 'Total Modules', key: 'modules', width: 16 },
      { header: 'Completed Modules', key: 'completedModules', width: 20 },
      { header: 'Average Progress (%)', key: 'progress', width: 22 },
      { header: 'Assessment Attempts', key: 'attempts', width: 20 },
      { header: 'Passed Attempts', key: 'passed', width: 17 },
      { header: 'Failed Attempts', key: 'failed', width: 17 },
    ]);

    for (const countyValue of counties) {
      const county = this.asRecord(countyValue);

      countySheet.addRow({
        county: this.stringValue(county['countyName']),
        code: this.stringValue(county['countyCode']),
        facilities: this.numberValue(county['totalFacilities']),
        cohorts: this.numberValue(county['totalCohorts']),
        mentors: this.numberValue(county['totalMentors']),
        memberships: this.numberValue(county['totalMenteeMemberships']),
        activeMentees: this.numberValue(county['activeMentees']),
        completedMentees: this.numberValue(county['completedMentees']),
        modules: this.numberValue(county['totalModules']),
        completedModules: this.numberValue(county['completedModules']),
        progress: this.numberValue(county['averageProgressPercentage']),
        attempts: this.numberValue(county['totalAssessmentAttempts']),
        passed: this.numberValue(county['passedAttempts']),
        failed: this.numberValue(county['failedAttempts']),
      });
    }

    // 3. FACILITY PERFORMANCE

    const facilitySheet = workbook.addWorksheet('Facility Performance');

    this.configureSheet(facilitySheet, [
      { header: 'Facility', key: 'facility', width: 30 },
      { header: 'MFL Code', key: 'mflCode', width: 16 },
      { header: 'County', key: 'county', width: 25 },
      { header: 'Facility Level', key: 'level', width: 18 },
      { header: 'Active', key: 'active', width: 14 },
      { header: 'Total Cohorts', key: 'cohorts', width: 16 },
      { header: 'Total Mentors', key: 'mentors', width: 16 },
      { header: 'Total Mentees', key: 'mentees', width: 16 },
      { header: 'Active Mentees', key: 'activeMentees', width: 17 },
      { header: 'Completed Mentees', key: 'completedMentees', width: 20 },
      { header: 'Total Modules', key: 'modules', width: 16 },
      { header: 'Completed Modules', key: 'completedModules', width: 20 },
      { header: 'Average Progress (%)', key: 'progress', width: 22 },
      { header: 'Assessment Attempts', key: 'attempts', width: 20 },
      { header: 'Passed Attempts', key: 'passed', width: 17 },
      { header: 'Failed Attempts', key: 'failed', width: 17 },
    ]);

    for (const facilityValue of facilities) {
      const facility = this.asRecord(facilityValue);

      facilitySheet.addRow({
        facility: this.stringValue(facility['facilityName']),
        mflCode: this.stringValue(facility['mflCode']),
        county: this.stringValue(facility['countyName']),
        level: this.stringValue(facility['facilityLevel']),
        active: facility['isActive'] === true ? 'Yes' : 'No',
        cohorts: this.numberValue(facility['totalCohorts']),
        mentors: this.numberValue(facility['totalMentors']),
        mentees: this.numberValue(facility['totalMentees']),
        activeMentees: this.numberValue(facility['activeMentees']),
        completedMentees: this.numberValue(facility['completedMentees']),
        modules: this.numberValue(facility['totalModules']),
        completedModules: this.numberValue(facility['completedModules']),
        progress: this.numberValue(facility['averageProgressPercentage']),
        attempts: this.numberValue(facility['totalAssessmentAttempts']),
        passed: this.numberValue(facility['passedAttempts']),
        failed: this.numberValue(facility['failedAttempts']),
      });
    }

    // 4. MENTOR PERFORMANCE

    const mentorSheet = workbook.addWorksheet('Mentor Performance');

    this.configureSheet(mentorSheet, [
      { header: 'Mentor', key: 'mentor', width: 30 },
      { header: 'Email', key: 'email', width: 32 },
      { header: 'Total Cohorts', key: 'cohorts', width: 16 },
      { header: 'Total Mentees', key: 'mentees', width: 16 },
      { header: 'Total Modules', key: 'modules', width: 16 },
      { header: 'Completed Modules', key: 'completedModules', width: 20 },
      { header: 'Average Progress (%)', key: 'progress', width: 22 },
      { header: 'Assessment Attempts', key: 'attempts', width: 20 },
      { header: 'Passed Attempts', key: 'passed', width: 17 },
      { header: 'Failed Attempts', key: 'failed', width: 17 },
    ]);

    for (const mentorValue of mentors) {
      const mentor = this.asRecord(mentorValue);

      mentorSheet.addRow({
        mentor: this.getPersonName(mentor),
        email: this.stringValue(mentor['email']),
        cohorts: this.numberValue(mentor['totalCohorts']),
        mentees: this.numberValue(mentor['totalMentees']),
        modules: this.numberValue(mentor['totalModules']),
        completedModules: this.numberValue(mentor['completedModules']),
        progress: this.numberValue(mentor['averageProgressPercentage']),
        attempts: this.numberValue(mentor['totalAssessmentAttempts']),
        passed: this.numberValue(mentor['passedAttempts']),
        failed: this.numberValue(mentor['failedAttempts']),
      });
    }

    // 5. MENTEE PERFORMANCE

    const menteeSheet = workbook.addWorksheet('Mentee Performance');

    this.configureSheet(menteeSheet, [
      { header: 'Mentee', key: 'mentee', width: 30 },
      { header: 'Email', key: 'email', width: 32 },
      { header: 'Cohort Memberships', key: 'memberships', width: 21 },
      { header: 'Total Modules', key: 'modules', width: 16 },
      { header: 'Completed Modules', key: 'completedModules', width: 20 },
      { header: 'Modules In Progress', key: 'inProgressModules', width: 21 },
      { header: 'Modules Not Started', key: 'notStartedModules', width: 21 },
      { header: 'Average Progress (%)', key: 'progress', width: 22 },
      { header: 'Assessment Attempts', key: 'attempts', width: 20 },
      { header: 'Passed Attempts', key: 'passed', width: 17 },
      { header: 'Failed Attempts', key: 'failed', width: 17 },
    ]);

    for (const menteeValue of mentees) {
      const mentee = this.asRecord(menteeValue);

      menteeSheet.addRow({
        mentee: this.getPersonName(mentee),
        email: this.stringValue(mentee['email']),
        memberships: this.numberValue(mentee['totalCohortMemberships']),
        modules: this.numberValue(mentee['totalModules']),
        completedModules: this.numberValue(mentee['completedModules']),
        inProgressModules: this.numberValue(mentee['inProgressModules']),
        notStartedModules: this.numberValue(mentee['notStartedModules']),
        progress: this.numberValue(mentee['averageProgressPercentage']),
        attempts: this.numberValue(mentee['totalAssessmentAttempts']),
        passed: this.numberValue(mentee['passedAttempts']),
        failed: this.numberValue(mentee['failedAttempts']),
      });
    }

    // 6. MODULE PERFORMANCE

    const moduleSheet = workbook.addWorksheet('Module Performance');

    this.configureSheet(moduleSheet, [
      { header: 'Module', key: 'module', width: 35 },
      { header: 'Description', key: 'description', width: 50 },
      { header: 'Module Status', key: 'status', width: 18 },
      { header: 'Total Progress Records', key: 'totalRecords', width: 23 },
      { header: 'Completed Records', key: 'completedRecords', width: 20 },
      { header: 'In Progress Records', key: 'inProgressRecords', width: 21 },
      { header: 'Not Started Records', key: 'notStartedRecords', width: 21 },
      { header: 'Average Progress (%)', key: 'progress', width: 22 },
      { header: 'Assessment Attempts', key: 'attempts', width: 20 },
      { header: 'Passed Attempts', key: 'passed', width: 17 },
      { header: 'Failed Attempts', key: 'failed', width: 17 },
    ]);

    for (const moduleValue of modules) {
      const module = this.asRecord(moduleValue);

      moduleSheet.addRow({
        module: this.stringValue(module['title']),
        description: this.stringValue(module['description']),
        status: this.stringValue(module['status']),
        totalRecords: this.numberValue(module['totalProgressRecords']),
        completedRecords: this.numberValue(module['completedProgressRecords']),
        inProgressRecords: this.numberValue(module['inProgressRecords']),
        notStartedRecords: this.numberValue(module['notStartedRecords']),
        progress: this.numberValue(module['averageProgressPercentage']),
        attempts: this.numberValue(module['totalAssessmentAttempts']),
        passed: this.numberValue(module['passedAttempts']),
        failed: this.numberValue(module['failedAttempts']),
      });
    }

    this.formatWorkbook(workbook);

    const output = await workbook.xlsx.writeBuffer();
    return Buffer.from(output);
  }

  // =====================================================
  // FEEDBACK, CHALLENGES AND ACTIONS EXPORT
  // =====================================================

  async generateFeedbackChallengesExcel(
    reportValue: unknown,
  ): Promise<Buffer> {
    const report = this.asRecord(reportValue);
    const summary = this.asRecord(report['summary']);

    const metadata = this.asRecord(report['metadata']);
    const filters = this.asRecord(metadata['filters']);

    const feedback = this.asRecord(report['feedback']);
    const feedbackSummary = this.asRecord(feedback['summary']);
    const feedbackBreakdowns = this.asRecord(feedback['breakdowns']);

    const challenges = this.asRecord(report['challenges']);
    const challengeSummary = this.asRecord(challenges['summary']);
    const challengeBreakdowns = this.asRecord(challenges['breakdowns']);

    const actions = this.asRecord(report['challengeActions']);
    const actionSummary = this.asRecord(actions['summary']);
    const actionBreakdowns = this.asRecord(actions['breakdowns']);

    const workbook = new ExcelJS.Workbook();

    workbook.creator = 'RMNCAH EmONC System';
    workbook.subject = 'EmONC Feedback and Challenges Report';
    workbook.title = 'EmONC Feedback and Challenges Report';
    workbook.created = new Date();

    // 1. OVERALL DASHBOARD

    const dashboard = workbook.addWorksheet('Report Dashboard');

    dashboard.columns = [
      { header: 'Metric', key: 'metric', width: 38 },
      { header: 'Value', key: 'value', width: 25 },
    ];

    dashboard.addRow({
      metric: 'Report Scope',
      value: this.stringValue(report['scope']),
    });

    dashboard.addRow({
      metric: 'Report Generated',
      value: this.dateValue(report['generatedAt']),
    });

    dashboard.addRow({
      metric: 'Start Date',
      value: this.dateValue(filters['startDate']),
    });

    dashboard.addRow({
      metric: 'End Date',
      value: this.dateValue(filters['endDate']),
    });

    dashboard.addRow({});

    const overallMetrics: [string, unknown][] = [
      ['Total Feedback', summary['totalFeedback']],
      ['Total Challenges', summary['totalChallenges']],
      ['Total Challenge Actions', summary['totalChallengeActions']],
      ['Pending Feedback Review', summary['pendingFeedbackReview']],
      ['Pending Challenge Review', summary['pendingChallengeReview']],
      ['Unresolved Challenges', summary['unresolvedChallenges']],
      ['Overdue Challenge Actions', summary['overdueChallengeActions']],
    ];

    for (const [metric, value] of overallMetrics) {
      dashboard.addRow({
        metric,
        value: this.numberValue(value),
      });
    }

    // 2. FEEDBACK SUMMARY

    const feedbackSheet = workbook.addWorksheet('Feedback Summary');

    this.configureSheet(feedbackSheet, [
      { header: 'Metric', key: 'metric', width: 35 },
      { header: 'Value', key: 'value', width: 22 },
    ]);

    const feedbackMetrics: [string, unknown][] = [
      ['Total Feedback', feedbackSummary['totalFeedback']],
      ['Reviewed Feedback', feedbackSummary['reviewedFeedback']],
      ['Pending Review', feedbackSummary['pendingReview']],
      ['Review Rate (%)', feedbackSummary['reviewRatePercentage']],
    ];

    for (const [metric, value] of feedbackMetrics) {
      feedbackSheet.addRow({
        metric,
        value: this.numberValue(value),
      });
    }

    // 3. FEEDBACK BREAKDOWNS

    const feedbackBreakdownSheet = workbook.addWorksheet(
      'Feedback Breakdowns',
    );

    this.configureSheet(feedbackBreakdownSheet, [
      { header: 'Breakdown Type', key: 'type', width: 25 },
      { header: 'Category / Name', key: 'label', width: 35 },
      { header: 'Count', key: 'count', width: 15 },
    ]);

    const feedbackBreakdownTypes = [
      ['Status', 'byStatus'],
      ['Category', 'byCategory'],
      ['County', 'byCounty'],
      ['Facility', 'byFacility'],
      ['Cohort', 'byCohort'],
      ['Module', 'byModule'],
    ] as const;

    for (const [label, key] of feedbackBreakdownTypes) {
      for (const itemValue of this.arrayValue(feedbackBreakdowns[key])) {
        const item = this.asRecord(itemValue);

        feedbackBreakdownSheet.addRow({
          type: label,
          label: this.stringValue(item['label']),
          count: this.numberValue(item['count']),
        });
      }
    }

    // 4. FEEDBACK TREND

    const feedbackTrendSheet = workbook.addWorksheet('Feedback Trend');

    this.configureSheet(feedbackTrendSheet, [
      { header: 'Date', key: 'date', width: 22 },
      { header: 'Feedback Count', key: 'count', width: 20 },
    ]);

    for (const trendValue of this.arrayValue(feedback['trend'])) {
      const trend = this.asRecord(trendValue);

      feedbackTrendSheet.addRow({
        date: this.stringValue(trend['date']),
        count: this.numberValue(trend['count']),
      });
    }

    // 5. CHALLENGE SUMMARY

    const challengeSheet = workbook.addWorksheet('Challenge Summary');

    this.configureSheet(challengeSheet, [
      { header: 'Metric', key: 'metric', width: 35 },
      { header: 'Value', key: 'value', width: 22 },
    ]);

    const challengeMetrics: [string, unknown][] = [
      ['Total Challenges', challengeSummary['totalChallenges']],
      ['Reviewed Challenges', challengeSummary['reviewedChallenges']],
      ['Pending Review', challengeSummary['pendingReview']],
      ['Resolved Challenges', challengeSummary['resolvedChallenges']],
      ['Unresolved Challenges', challengeSummary['unresolvedChallenges']],
      ['Review Rate (%)', challengeSummary['reviewRatePercentage']],
      ['Resolution Rate (%)', challengeSummary['resolutionRatePercentage']],
    ];

    for (const [metric, value] of challengeMetrics) {
      challengeSheet.addRow({
        metric,
        value: this.numberValue(value),
      });
    }

    // 6. CHALLENGE BREAKDOWNS

    const challengeBreakdownSheet = workbook.addWorksheet(
      'Challenge Breakdowns',
    );

    this.configureSheet(challengeBreakdownSheet, [
      { header: 'Breakdown Type', key: 'type', width: 25 },
      { header: 'Category / Name', key: 'label', width: 35 },
      { header: 'Count', key: 'count', width: 15 },
    ]);

    const challengeBreakdownTypes = [
      ['Status', 'byStatus'],
      ['Category', 'byCategory'],
      ['Priority', 'byPriority'],
      ['County', 'byCounty'],
      ['Facility', 'byFacility'],
      ['Cohort', 'byCohort'],
      ['Module', 'byModule'],
    ] as const;

    for (const [label, key] of challengeBreakdownTypes) {
      for (const itemValue of this.arrayValue(challengeBreakdowns[key])) {
        const item = this.asRecord(itemValue);

        challengeBreakdownSheet.addRow({
          type: label,
          label: this.stringValue(item['label']),
          count: this.numberValue(item['count']),
        });
      }
    }

    // 7. CHALLENGE TREND

    const challengeTrendSheet = workbook.addWorksheet('Challenge Trend');

    this.configureSheet(challengeTrendSheet, [
      { header: 'Date', key: 'date', width: 22 },
      { header: 'Challenge Count', key: 'count', width: 20 },
    ]);

    for (const trendValue of this.arrayValue(challenges['trend'])) {
      const trend = this.asRecord(trendValue);

      challengeTrendSheet.addRow({
        date: this.stringValue(trend['date']),
        count: this.numberValue(trend['count']),
      });
    }

    // 8. CHALLENGE ACTIONS

    const actionSheet = workbook.addWorksheet('Challenge Actions');

    this.configureSheet(actionSheet, [
      { header: 'Metric', key: 'metric', width: 35 },
      { header: 'Value', key: 'value', width: 22 },
    ]);

    const actionMetrics: [string, unknown][] = [
      ['Total Actions', actionSummary['totalActions']],
      ['Submitted Actions', actionSummary['submittedActions']],
      ['Verified Actions', actionSummary['verifiedActions']],
      ['Pending Verification', actionSummary['pendingVerification']],
      ['Overdue Actions', actionSummary['overdueActions']],
      ['Unsubmitted Actions', actionSummary['unsubmittedActions']],
    ];

    for (const [metric, value] of actionMetrics) {
      actionSheet.addRow({
        metric,
        value: this.numberValue(value),
      });
    }

    // 9. CHALLENGE ACTION STATUS BREAKDOWN

    const actionBreakdownSheet = workbook.addWorksheet(
      'Action Status Breakdown',
    );

    this.configureSheet(actionBreakdownSheet, [
      { header: 'Status', key: 'status', width: 30 },
      { header: 'Count', key: 'count', width: 15 },
    ]);

    for (const itemValue of this.arrayValue(actionBreakdowns['byStatus'])) {
      const item = this.asRecord(itemValue);

      actionBreakdownSheet.addRow({
        status: this.stringValue(item['label']),
        count: this.numberValue(item['count']),
      });
    }

    this.formatWorkbook(workbook);

    const output = await workbook.xlsx.writeBuffer();
    return Buffer.from(output);
  }

  // =====================================================
  // SHARED WORKSHEET CONFIGURATION
  // =====================================================

  private configureSheet(
    worksheet: ExcelJS.Worksheet,
    columns: Partial<ExcelJS.Column>[],
  ): void {
    worksheet.columns = columns;
    worksheet.views = [{ state: 'frozen', ySplit: 1 }];
  }

  private formatWorkbook(workbook: ExcelJS.Workbook): void {
    for (const worksheet of workbook.worksheets) {
      const header = worksheet.getRow(1);

      header.font = {
        bold: true,
        color: { argb: 'FFFFFFFF' },
      };

      header.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF1F4E78' },
      };

      header.alignment = {
        vertical: 'middle',
        horizontal: 'center',
        wrapText: true,
      };

      header.height = 30;

      if (worksheet.rowCount > 1 && worksheet.columnCount > 0) {
        worksheet.autoFilter = {
          from: {
            row: 1,
            column: 1,
          },
          to: {
            row: worksheet.rowCount,
            column: worksheet.columnCount,
          },
        };
      }

      worksheet.eachRow((row, rowNumber) => {
        if (rowNumber > 1) {
          row.alignment = {
            vertical: 'middle',
            wrapText: true,
          };

          if (rowNumber % 2 === 0) {
            row.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FFF2F6FA' },
            };
          }
        }
      });
    }
  }

  // =====================================================
  // SHARED VALUE HELPERS
  // =====================================================

  private asRecord(value: unknown): ReportRecord {
    if (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value)
    ) {
      return value as ReportRecord;
    }

    return {};
  }

  private arrayValue(value: unknown): unknown[] {
    return Array.isArray(value) ? value : [];
  }

  private stringValue(value: unknown): string {
    if (value === null || value === undefined) {
      return '';
    }

    return String(value);
  }

  private numberValue(value: unknown): number | null {
    if (
      value === null ||
      value === undefined ||
      value === ''
    ) {
      return null;
    }

    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private dateValue(value: unknown): Date | null {
    if (!value) {
      return null;
    }

    const date =
      value instanceof Date ? value : new Date(String(value));

    return Number.isNaN(date.getTime()) ? null : date;
  }

  private getPersonName(person: ReportRecord): string {
    const fullName = this.stringValue(
      person['fullName'] ?? person['name'],
    );

    if (fullName) {
      return fullName;
    }

    const composedName = [
      person['firstName'],
      person['lastName'],
    ]
      .filter(Boolean)
      .map((part) => String(part))
      .join(' ')
      .trim();

    return composedName || this.stringValue(person['id']);
  }
}
