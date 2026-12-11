
import {
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Cohort } from '../../../cohorts/entities/cohort.entity.js';
import { County } from '../../../../locations/counties/entities/county.entity.js';
import { Facility } from '../../../../facilities/entities/facility.entity.js';

import { UserRoleAssignment } from '../../../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { SystemModule } from '../../../../shared/rbac/enum/system-module.enum.js';
import { RoleScopeType } from '../../../../shared/rbac/enum/role-scope-type.enum.js';
import { AccountStatus } from '../../../../shared/users/enum/users.enum.js';

import { MentorReportService } from '../../mentor/mentor-report/mentor-report.service.js';
import { ReportsService } from '../../reports/reports.service.js';
import { ProgressStatus } from '../../../progress/enums/progress-status.enum.js';

@Injectable()
export class ProgramLeadReportService {
  constructor(
    @InjectRepository(Cohort)
    private readonly cohortRepository: Repository<Cohort>,

    @InjectRepository(County)
    private readonly countyRepository: Repository<County>,

    @InjectRepository(Facility)
    private readonly facilityRepository: Repository<Facility>,

    @InjectRepository(UserRoleAssignment)
    private readonly userRoleAssignmentRepository: Repository<UserRoleAssignment>,

    private readonly mentorReportService: MentorReportService,

    private readonly reportsService: ReportsService,
  ) {}

  /**
   * Ensure that the requesting user is an active
   * EMONC Program Lead with a role-only assignment.
   */
  private async validateProgramLead(userId: string): Promise<void> {
    const now = new Date();

    const assignment = await this.userRoleAssignmentRepository
      .createQueryBuilder('assignment')
      .innerJoin('assignment.role', 'role')
      .innerJoin('assignment.user', 'user')
      .where('assignment.userId = :userId', { userId })
      .andWhere('assignment.organizationAssignmentId IS NULL')
      .andWhere('assignment.revokedAt IS NULL')
      .andWhere(
        '(assignment.expiresAt IS NULL OR assignment.expiresAt > :now)',
        { now },
      )
      .andWhere('role.code = :roleCode', {
        roleCode: 'PROGRAM_LEAD',
      })
      .andWhere('role.module = :module', {
        module: SystemModule.EMONC,
      })
      .andWhere('role.scopeType = :scopeType', {
        scopeType: RoleScopeType.ROLE_ONLY,
      })
      .andWhere('role.isActive = :roleActive', {
        roleActive: true,
      })
      .andWhere('user.status = :userStatus', {
        userStatus: AccountStatus.ACTIVE,
      })
      .andWhere('user.deletedAt IS NULL')
      .getOne();

    if (!assignment) {
      throw new ForbiddenException(
        'Only active EMONC Program Leads can access programme reports.',
      );
    }
  }

  /**
   * Build programme-wide reporting data.
   */
  private async buildProgramReport(userId: string) {
    await this.validateProgramLead(userId);

    const [cohorts, counties, facilities] = await Promise.all([
      this.cohortRepository.find({
        relations: {
          facility: {
            subCounty: {
              county: true,
            },
          },
          mentor: true,
        },
        order: {
          createdAt: 'DESC',
        },
      }),

      this.countyRepository.find({
        order: {
          name: 'ASC',
        },
      }),

      this.facilityRepository.find({
        relations: {
          subCounty: {
            county: true,
          },
        },
        order: {
          name: 'ASC',
        },
      }),
    ]);

    const cohortMap = new Map(
      cohorts.map((cohort) => [cohort.id, cohort]),
    );

    const cohortReports = await Promise.all(
      cohorts.map((cohort) =>
        this.mentorReportService.buildCohortReport(cohort),
      ),
    );

    const countyMap = new Map<string, any>();
    const facilityMap = new Map<string, any>();
    const mentorMap = new Map<string, any>();
    const menteeMap = new Map<string, any>();
    const moduleMap = new Map<string, any>();

    // Initialize all counties, including counties without cohorts.
    for (const county of counties) {
      countyMap.set(county.id, {
        countyId: county.id,
        countyName: county.name,
        countyCode: county.code,
        totalFacilities: 0,
        totalCohorts: 0,
        totalMentors: 0,
        totalMenteeMemberships: 0,
        activeMentees: 0,
        completedMentees: 0,
        totalModules: 0,
        completedModules: 0,
        totalAssessmentAttempts: 0,
        passedAttempts: 0,
        failedAttempts: 0,
        progressTotal: 0,
        progressCount: 0,
        facilities: new Set<string>(),
        mentors: new Set<string>(),
      });
    }

    // Initialize all facilities, including facilities without cohorts.
    for (const facility of facilities) {
      const county = facility.subCounty?.county;

      facilityMap.set(facility.id, {
        facilityId: facility.id,
        facilityName: facility.name,
        mflCode: facility.mflCode,
        facilityLevel: facility.level,
        isActive: facility.isActive,
        countyId: county?.id ?? null,
        countyName: county?.name ?? null,
        totalCohorts: 0,
        totalMentees: 0,
        activeMentees: 0,
        completedMentees: 0,
        totalModules: 0,
        completedModules: 0,
        totalAssessmentAttempts: 0,
        passedAttempts: 0,
        failedAttempts: 0,
        progressTotal: 0,
        progressCount: 0,
        mentors: new Set<string>(),
      });

      if (county) {
        const countyEntry = countyMap.get(county.id);

        if (countyEntry) {
          countyEntry.totalFacilities += 1;
        }
      }
    }

    let totalCohorts = 0;
    let totalMenteeMemberships = 0;
    let totalModules = 0;
    let completedModules = 0;
    let totalAssessmentAttempts = 0;
    let passedAttempts = 0;
    let failedAttempts = 0;

    const activeMenteeIds = new Set<string>();
    const completedMenteeIds = new Set<string>();
    const mentorIds = new Set<string>();

    for (const report of cohortReports) {
      const cohort = report.cohort;
      const facility = report.facility;
      const summary = report.summary;

      const cohortEntity = cohortMap.get(cohort.id);
      const county = cohortEntity?.facility?.subCounty?.county;

      totalCohorts += 1;
      totalMenteeMemberships += summary.totalMentees ?? 0;
      totalModules += summary.totalModules ?? 0;
      completedModules += summary.completedModules ?? 0;
      totalAssessmentAttempts +=
        summary.totalAssessmentAttempts ?? 0;
      passedAttempts += summary.passedAttempts ?? 0;
      failedAttempts += summary.failedAttempts ?? 0;

      const facilityId = facility?.id ?? cohortEntity?.facilityId;

      const facilityEntry = facilityId
        ? facilityMap.get(facilityId)
        : null;

      const countyEntry = county?.id
        ? countyMap.get(county.id)
        : null;

      if (facilityEntry) {
        facilityEntry.totalCohorts += 1;
        facilityEntry.totalMentees += summary.totalMentees ?? 0;
        facilityEntry.activeMentees += summary.activeMentees ?? 0;
        facilityEntry.completedMentees +=
          summary.completedMentees ?? 0;
        facilityEntry.totalModules += summary.totalModules ?? 0;
        facilityEntry.completedModules +=
          summary.completedModules ?? 0;
        facilityEntry.totalAssessmentAttempts +=
          summary.totalAssessmentAttempts ?? 0;
        facilityEntry.passedAttempts += summary.passedAttempts ?? 0;
        facilityEntry.failedAttempts += summary.failedAttempts ?? 0;

        facilityEntry.progressTotal +=
          (summary.averageProgressPercentage ?? 0) *
          (summary.totalMentees ?? 0);

        facilityEntry.progressCount += summary.totalMentees ?? 0;
      }

      if (countyEntry) {
        countyEntry.totalCohorts += 1;
        countyEntry.totalMenteeMemberships +=
          summary.totalMentees ?? 0;
        countyEntry.activeMentees += summary.activeMentees ?? 0;
        countyEntry.completedMentees +=
          summary.completedMentees ?? 0;
        countyEntry.totalModules += summary.totalModules ?? 0;
        countyEntry.completedModules +=
          summary.completedModules ?? 0;
        countyEntry.totalAssessmentAttempts +=
          summary.totalAssessmentAttempts ?? 0;
        countyEntry.passedAttempts += summary.passedAttempts ?? 0;
        countyEntry.failedAttempts += summary.failedAttempts ?? 0;

        countyEntry.progressTotal +=
          (summary.averageProgressPercentage ?? 0) *
          (summary.totalMentees ?? 0);

        countyEntry.progressCount += summary.totalMentees ?? 0;

        if (facilityId) {
          countyEntry.facilities.add(facilityId);
        }
      }

      // Mentor performance.
      const mentor = cohortEntity?.mentor;

      if (mentor) {
        mentorIds.add(mentor.id);

        const mentorEntry = mentorMap.get(mentor.id) ?? {
          mentorId: mentor.id,
          firstName: mentor.firstName,
          lastName: mentor.lastName,
          fullName: `${mentor.firstName} ${mentor.lastName}`,
          email: mentor.email,
          totalCohorts: 0,
          totalMentees: 0,
          totalModules: 0,
          completedModules: 0,
          totalAssessmentAttempts: 0,
          passedAttempts: 0,
          failedAttempts: 0,
          progressTotal: 0,
          progressCount: 0,
        };

        mentorEntry.totalCohorts += 1;
        mentorEntry.totalMentees += summary.totalMentees ?? 0;
        mentorEntry.totalModules += summary.totalModules ?? 0;
        mentorEntry.completedModules +=
          summary.completedModules ?? 0;
        mentorEntry.totalAssessmentAttempts +=
          summary.totalAssessmentAttempts ?? 0;
        mentorEntry.passedAttempts += summary.passedAttempts ?? 0;
        mentorEntry.failedAttempts += summary.failedAttempts ?? 0;

        mentorEntry.progressTotal +=
          (summary.averageProgressPercentage ?? 0) *
          (summary.totalMentees ?? 0);

        mentorEntry.progressCount += summary.totalMentees ?? 0;

        mentorMap.set(mentor.id, mentorEntry);

        if (facilityEntry) {
          facilityEntry.mentors.add(mentor.id);
        }

        if (countyEntry) {
          countyEntry.mentors.add(mentor.id);
        }
      }

      // Mentee and module performance.
      for (const mentee of report.mentees ?? []) {
        const menteeEntry = menteeMap.get(mentee.id) ?? {
          menteeId: mentee.id,
          firstName: mentee.firstName,
          lastName: mentee.lastName,
          fullName: mentee.fullName,
          email: mentee.email,
          totalCohortMemberships: 0,
          totalModules: 0,
          completedModules: 0,
          inProgressModules: 0,
          notStartedModules: 0,
          totalAssessmentAttempts: 0,
          passedAttempts: 0,
          failedAttempts: 0,
          progressTotal: 0,
          progressCount: 0,
        };

        menteeEntry.totalCohortMemberships += 1;
        menteeEntry.totalModules +=
          mentee.summary?.totalModules ?? 0;
        menteeEntry.completedModules +=
          mentee.summary?.completedModules ?? 0;
        menteeEntry.inProgressModules +=
          mentee.summary?.inProgressModules ?? 0;
        menteeEntry.notStartedModules +=
          mentee.summary?.notStartedModules ?? 0;
        menteeEntry.totalAssessmentAttempts +=
          mentee.summary?.totalAssessmentAttempts ?? 0;
        menteeEntry.passedAttempts +=
          mentee.summary?.passedAttempts ?? 0;
        menteeEntry.failedAttempts +=
          mentee.summary?.failedAttempts ?? 0;

        menteeEntry.progressTotal +=
          (mentee.summary?.averageProgressPercentage ?? 0) *
          (mentee.summary?.totalModules ?? 0);

        menteeEntry.progressCount +=
          mentee.summary?.totalModules ?? 0;

        menteeMap.set(mentee.id, menteeEntry);

        const membershipStatus = mentee.membership?.status;

        if (membershipStatus === 'ACTIVE') {
          activeMenteeIds.add(mentee.id);
        }

        if (membershipStatus === 'COMPLETED') {
          completedMenteeIds.add(mentee.id);
        }

        for (const moduleProgress of mentee.modules ?? []) {
          const module = moduleProgress.module;

          if (!module?.id) {
            continue;
          }

          const moduleEntry = moduleMap.get(module.id) ?? {
            moduleId: module.id,
            title: module.title,
            description: module.description,
            status: module.status,
            totalProgressRecords: 0,
            completedProgressRecords: 0,
            inProgressRecords: 0,
            notStartedRecords: 0,
            progressTotal: 0,
            progressCount: 0,
            totalAssessmentAttempts: 0,
            passedAttempts: 0,
            failedAttempts: 0,
          };

          moduleEntry.totalProgressRecords += 1;

          if (moduleProgress.status === ProgressStatus.COMPLETED) {
            moduleEntry.completedProgressRecords += 1;
          } else if (moduleProgress.status === ProgressStatus.IN_PROGRESS) {
            moduleEntry.inProgressRecords += 1;
          } else {
            moduleEntry.notStartedRecords += 1;
          }

          moduleEntry.progressTotal +=
            moduleProgress.progressPercentage ?? 0;

          moduleEntry.progressCount += 1;

          for (const attempt of moduleProgress.assessments ?? []) {
            moduleEntry.totalAssessmentAttempts += 1;

            if (attempt.status === 'PASSED') {
              moduleEntry.passedAttempts += 1;
            } else if (attempt.status === 'FAILED') {
              moduleEntry.failedAttempts += 1;
            }
          }

          moduleMap.set(module.id, moduleEntry);
        }
      }
    }

    const calculateAverage = (
      total: number,
      count: number,
    ): number => {
      return this.reportsService.calculatePercentage(
        total,
        count,
        2,
      );
    };

    const countiesResult = Array.from(countyMap.values()).map(
      (county) => ({
        ...county,
        totalMentors: county.mentors.size,
        averageProgressPercentage: calculateAverage(
          county.progressTotal,
          county.progressCount,
        ),
        facilities: undefined,
        mentors: undefined,
        progressTotal: undefined,
        progressCount: undefined,
      }),
    );

    const facilitiesResult = Array.from(facilityMap.values()).map(
      (facility) => ({
        ...facility,
        totalMentors: facility.mentors.size,
        averageProgressPercentage: calculateAverage(
          facility.progressTotal,
          facility.progressCount,
        ),
        mentors: undefined,
        progressTotal: undefined,
        progressCount: undefined,
      }),
    );

    const mentorsResult = Array.from(mentorMap.values()).map(
      (mentor) => ({
        ...mentor,
        averageProgressPercentage: calculateAverage(
          mentor.progressTotal,
          mentor.progressCount,
        ),
        progressTotal: undefined,
        progressCount: undefined,
      }),
    );

    const menteesResult = Array.from(menteeMap.values()).map(
      (mentee) => ({
        ...mentee,
        averageProgressPercentage: calculateAverage(
          mentee.progressTotal,
          mentee.progressCount,
        ),
        progressTotal: undefined,
        progressCount: undefined,
      }),
    );

    const modulesResult = Array.from(moduleMap.values()).map(
      (module) => ({
        ...module,
        averageProgressPercentage: calculateAverage(
          module.progressTotal,
          module.progressCount,
        ),
        progressTotal: undefined,
        progressCount: undefined,
      }),
    );

    const metadata = this.reportsService.buildReportMetadata();

    return {
      generatedAt: metadata.generatedAt,
      metadata,

      summary: {
        totalCounties: counties.length,
        totalFacilities: facilities.length,
        totalCohorts,
        totalMentors: mentorIds.size,
        totalMentees: menteeMap.size,
        activeMentees: activeMenteeIds.size,
        completedMentees: completedMenteeIds.size,
        totalMenteeMemberships,
        totalModules,
        completedModules,
        totalAssessmentAttempts,
        passedAttempts,
        failedAttempts,
        averageProgressPercentage: calculateAverage(
          cohortReports.reduce(
            (total, report) =>
              total +
              (report.summary.averageProgressPercentage ?? 0) *
                (report.summary.totalMentees ?? 0),
            0,
          ),
          totalMenteeMemberships,
        ),
      },

      counties: countiesResult,
      facilities: facilitiesResult,
      mentors: mentorsResult,
      mentees: menteesResult,
      modules: modulesResult,
    };
  }

  /**
   * Return the complete programme report for Excel export.
   * Validation is performed inside buildProgramReport.
   */
  async getProgramReportForExport(userId: string) {
    return this.buildProgramReport(userId);
  }

  /**
   * Programme dashboard.
   */
  async getProgramDashboard(userId: string) {
    const report = await this.buildProgramReport(userId);

    return {
      generatedAt: report.generatedAt,
      metadata: report.metadata,
      summary: report.summary,
    };
  }

  /**
   * County-level performance.
   */
  async getCountyPerformance(userId: string) {
    const report = await this.buildProgramReport(userId);

    return {
      generatedAt: report.generatedAt,
      metadata: report.metadata,
      counties: report.counties,
    };
  }

  /**
   * Facility-level performance.
   */
  async getFacilityPerformance(userId: string) {
    const report = await this.buildProgramReport(userId);

    return {
      generatedAt: report.generatedAt,
      metadata: report.metadata,
      facilities: report.facilities,
    };
  }

  /**
   * Mentor-level performance.
   */
  async getMentorPerformance(userId: string) {
    const report = await this.buildProgramReport(userId);

    return {
      generatedAt: report.generatedAt,
      metadata: report.metadata,
      mentors: report.mentors,
    };
  }

  /**
   * Mentee-level performance.
   */
  async getMenteePerformance(userId: string) {
    const report = await this.buildProgramReport(userId);

    return {
      generatedAt: report.generatedAt,
      metadata: report.metadata,
      mentees: report.mentees,
    };
  }

  /**
   * Module-level performance.
   */
  async getModulePerformance(userId: string) {
    const report = await this.buildProgramReport(userId);

    return {
      generatedAt: report.generatedAt,
      metadata: report.metadata,
      modules: report.modules,
    };
  }
}
