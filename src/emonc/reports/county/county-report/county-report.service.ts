
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  IsNull,
  LessThanOrEqual,
  Repository,
} from 'typeorm';

import { Cohort } from '../../../cohorts/entities/cohort.entity.js';
import { County } from '../../../../locations/counties/entities/county.entity.js';
import { UserOrganizationAssignment } from '../../../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';
import { UserRoleAssignment } from '../../../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';

import { OrganizationLevel } from '../../../../shared/user-organization-assignments/enum/organization-level.enum.js';
import { SystemModule } from '../../../../shared/rbac/enum/system-module.enum.js';
import { RoleScopeType } from '../../../../shared/rbac/enum/role-scope-type.enum.js';

import { MentorReportService } from '../../mentor/mentor-report/mentor-report.service.js';
import { ReportsService } from '../../reports/reports.service.js';

@Injectable()
export class CountyReportService {
  constructor(
    @InjectRepository(Cohort)
    private readonly cohortRepository: Repository<Cohort>,

    @InjectRepository(County)
    private readonly countyRepository: Repository<County>,

    @InjectRepository(UserOrganizationAssignment)
    private readonly organizationAssignmentRepository: Repository<UserOrganizationAssignment>,

    @InjectRepository(UserRoleAssignment)
    private readonly userRoleAssignmentRepository: Repository<UserRoleAssignment>,

    private readonly mentorReportService: MentorReportService,

    private readonly reportsService: ReportsService,
  ) {}

  /**
   * Resolve and validate the County Mentor RH's selected county assignment.
   * County scope is never accepted from request parameters.
   */
  private async getAuthorizedCounty(
    userId: string,
    organizationAssignmentId: string,
  ) {
    if (!organizationAssignmentId?.trim()) {
      throw new BadRequestException(
        'The x-organization-assignment-id header is required.',
      );
    }

    const now = new Date();

    const assignment =
      await this.organizationAssignmentRepository.findOne({
        where: {
          id: organizationAssignmentId,
          userId,
          level: OrganizationLevel.COUNTY,
          endDate: IsNull(),
          startDate: LessThanOrEqual(now),
        },
      });

    if (!assignment || !assignment.countyId) {
      throw new ForbiddenException(
        'You do not have an active county organization assignment.',
      );
    }

    const roleAssignment =
      await this.userRoleAssignmentRepository
        .createQueryBuilder('userRoleAssignment')
        .innerJoinAndSelect(
          'userRoleAssignment.role',
          'role',
        )
        .where(
          'userRoleAssignment.userId = :userId',
          { userId },
        )
        .andWhere(
          'userRoleAssignment.organizationAssignmentId = :organizationAssignmentId',
          { organizationAssignmentId },
        )
        .andWhere(
          'userRoleAssignment.revokedAt IS NULL',
        )
        .andWhere(
          '(userRoleAssignment.expiresAt IS NULL OR userRoleAssignment.expiresAt > :now)',
          { now },
        )
        .andWhere('role.code = :roleCode', {
          roleCode: 'COUNTY_MENTOR_RH',
        })
        .andWhere('role.module = :module', {
          module: SystemModule.EMONC,
        })
        .andWhere('role.scopeType = :scopeType', {
          scopeType: RoleScopeType.ORGANIZATION,
        })
        .andWhere(
          'role.organizationLevel = :organizationLevel',
          {
            organizationLevel: OrganizationLevel.COUNTY,
          },
        )
        .andWhere('role.isActive = :isActive', {
          isActive: true,
        })
        .getOne();

    if (!roleAssignment) {
      throw new ForbiddenException(
        'An active County Mentor RH role assigned to this county is required.',
      );
    }

    const county = await this.countyRepository.findOne({
      where: {
        id: assignment.countyId,
      },
    });

    if (!county) {
      throw new NotFoundException(
        'Assigned county was not found.',
      );
    }

    return {
      assignment,
      county,
    };
  }

  /**
   * Build the detailed county report and its facility,
   * mentor and mentee breakdowns.
   */
  async getCountyReport(
    userId: string,
    organizationAssignmentId: string,
  ) {
    const { county } = await this.getAuthorizedCounty(
      userId,
      organizationAssignmentId,
    );

    const cohorts = await this.cohortRepository
      .createQueryBuilder('cohort')
      .innerJoinAndSelect(
        'cohort.facility',
        'facility',
      )
      .innerJoin(
        'facility.subCounty',
        'subCounty',
      )
      .leftJoinAndSelect(
        'cohort.mentor',
        'mentor',
      )
      .where('subCounty.countyId = :countyId', {
        countyId: county.id,
      })
      .orderBy('cohort.createdAt', 'DESC')
      .getMany();

    const reports = await Promise.all(
      cohorts.map((cohort) =>
        this.mentorReportService.buildCohortReport(cohort),
      ),
    );

    const facilityMap = new Map<string, any>();
    const mentorMap = new Map<string, any>();

    for (let index = 0; index < cohorts.length; index++) {
      const cohort = cohorts[index];
      const report = reports[index];

      const facility = cohort.facility;

      if (facility) {
        const existing = facilityMap.get(facility.id) ?? {
          facility: {
            id: facility.id,
            name: facility.name,
            mflCode: facility.mflCode,
            level: facility.level,
            isActive: facility.isActive,
          },
          totalCohorts: 0,
          activeCohorts: 0,
          completedCohorts: 0,
          totalMentees: 0,
          activeMentees: 0,
          completedMentees: 0,
          averageProgressPercentage: 0,
          totalAssessmentAttempts: 0,
          passedAttempts: 0,
          failedAttempts: 0,
        };

        existing.totalCohorts++;

        existing.activeCohorts +=
          cohort.status === 'ACTIVE' ? 1 : 0;

        existing.completedCohorts +=
          cohort.status === 'COMPLETED' ? 1 : 0;

        existing.totalMentees +=
          report.summary.totalMentees;

        existing.activeMentees +=
          report.summary.activeMentees;

        existing.completedMentees +=
          report.summary.completedMentees;

        existing.totalAssessmentAttempts +=
          report.summary.totalAssessmentAttempts;

        existing.passedAttempts +=
          report.summary.passedAttempts;

        existing.failedAttempts +=
          report.summary.failedAttempts;

        existing._weightedProgress =
          (existing._weightedProgress ?? 0) +
          report.summary.averageProgressPercentage *
            report.summary.totalProgressRecords;

        existing._totalProgressRecords =
          (existing._totalProgressRecords ?? 0) +
          report.summary.totalProgressRecords;

        facilityMap.set(facility.id, existing);
      }

      if (cohort.mentorId) {
        const existing = mentorMap.get(cohort.mentorId) ?? {
          mentor: cohort.mentor
            ? {
                id: cohort.mentor.id,
                firstName: cohort.mentor.firstName,
                lastName: cohort.mentor.lastName,
                email: cohort.mentor.email,
              }
            : {
                id: cohort.mentorId,
              },
          totalCohorts: 0,
          activeCohorts: 0,
          completedCohorts: 0,
          totalMentees: 0,
          activeMentees: 0,
          completedMentees: 0,
          totalAssessmentAttempts: 0,
          passedAttempts: 0,
          failedAttempts: 0,
        };

        existing.totalCohorts++;

        existing.activeCohorts +=
          cohort.status === 'ACTIVE' ? 1 : 0;

        existing.completedCohorts +=
          cohort.status === 'COMPLETED' ? 1 : 0;

        existing.totalMentees +=
          report.summary.totalMentees;

        existing.activeMentees +=
          report.summary.activeMentees;

        existing.completedMentees +=
          report.summary.completedMentees;

        existing.totalAssessmentAttempts +=
          report.summary.totalAssessmentAttempts;

        existing.passedAttempts +=
          report.summary.passedAttempts;

        existing.failedAttempts +=
          report.summary.failedAttempts;

        mentorMap.set(cohort.mentorId, existing);
      }
    }

    const facilities = Array.from(facilityMap.values()).map(
      (item) => {
        const averageProgressPercentage =
          this.reportsService.calculatePercentage(
            item._weightedProgress ?? 0,
            item._totalProgressRecords ?? 0,
            2,
          );

        const {
          _weightedProgress,
          _totalProgressRecords,
          ...facilityReport
        } = item;

        return {
          ...facilityReport,
          averageProgressPercentage,
        };
      },
    );

    const allMentees = reports.flatMap((report) =>
      report.mentees.map((mentee) => ({
        ...mentee,
        cohort: report.cohort,
        facility: report.facility,
      })),
    );

    const totalProgressRecords = reports.reduce(
      (total, report) =>
        total + report.summary.totalProgressRecords,
      0,
    );

    const weightedProgress = reports.reduce(
      (total, report) =>
        total +
        report.summary.averageProgressPercentage *
          report.summary.totalProgressRecords,
      0,
    );

    const summary = {
      totalCohorts: reports.length,

      activeCohorts: reports.filter(
        (report) => report.cohort.status === 'ACTIVE',
      ).length,

      completedCohorts: reports.filter(
        (report) => report.cohort.status === 'COMPLETED',
      ).length,

      totalFacilities: facilityMap.size,

      activeFacilities: new Set(
        cohorts
          .filter((cohort) => cohort.facility?.isActive)
          .map((cohort) => cohort.facility.id),
      ).size,

      totalMentors: mentorMap.size,

      totalMentees: reports.reduce(
        (total, report) =>
          total + report.summary.totalMentees,
        0,
      ),

      activeMentees: reports.reduce(
        (total, report) =>
          total + report.summary.activeMentees,
        0,
      ),

      completedMentees: reports.reduce(
        (total, report) =>
          total + report.summary.completedMentees,
        0,
      ),

      totalModules: reports.reduce(
        (total, report) =>
          total + report.summary.totalModules,
        0,
      ),

      completedModules: reports.reduce(
        (total, report) =>
          total + report.summary.completedModules,
        0,
      ),

      inProgressModules: reports.reduce(
        (total, report) =>
          total + report.summary.inProgressModules,
        0,
      ),

      notStartedModules: reports.reduce(
        (total, report) =>
          total + report.summary.notStartedModules,
        0,
      ),

      averageProgressPercentage:
        this.reportsService.calculatePercentage(
          weightedProgress,
          totalProgressRecords,
          2,
        ),

      totalAssessmentAttempts: reports.reduce(
        (total, report) =>
          total + report.summary.totalAssessmentAttempts,
        0,
      ),

      passedAttempts: reports.reduce(
        (total, report) =>
          total + report.summary.passedAttempts,
        0,
      ),

      failedAttempts: reports.reduce(
        (total, report) =>
          total + report.summary.failedAttempts,
        0,
      ),
    };

    const metadata =
      this.reportsService.buildReportMetadata();

    return {
      generatedAt: metadata.generatedAt,
      metadata,

      county: {
        id: county.id,
        name: county.name,
        code: county.code,
      },

      summary,
      facilities,
      mentors: Array.from(mentorMap.values()),
      mentees: allMentees,

      cohorts: reports.map((report) => ({
        cohort: report.cohort,
        facility: report.facility,
        summary: report.summary,
      })),
    };
  }

  async getCountySummary(
    userId: string,
    organizationAssignmentId: string,
  ) {
    const report = await this.getCountyReport(
      userId,
      organizationAssignmentId,
    );

    return {
      generatedAt: report.generatedAt,
      metadata: report.metadata,
      county: report.county,
      summary: report.summary,
    };
  }

  async getCountyFacilities(
    userId: string,
    organizationAssignmentId: string,
  ) {
    const report = await this.getCountyReport(
      userId,
      organizationAssignmentId,
    );

    return {
      generatedAt: report.generatedAt,
      metadata: report.metadata,
      county: report.county,
      facilities: report.facilities,
    };
  }

  async getCountyMentors(
    userId: string,
    organizationAssignmentId: string,
  ) {
    const report = await this.getCountyReport(
      userId,
      organizationAssignmentId,
    );

    return {
      generatedAt: report.generatedAt,
      metadata: report.metadata,
      county: report.county,
      mentors: report.mentors,
    };
  }

  async getCountyMentees(
    userId: string,
    organizationAssignmentId: string,
  ) {
    const report = await this.getCountyReport(
      userId,
      organizationAssignmentId,
    );

    return {
      generatedAt: report.generatedAt,
      metadata: report.metadata,
      county: report.county,
      mentees: report.mentees,
    };
  }

  async getDetailedCountyCohortReports(
    userId: string,
    organizationAssignmentId: string,
  ) {
    await this.getAuthorizedCounty(
      userId,
      organizationAssignmentId,
    );

    const report = await this.getCountyReport(
      userId,
      organizationAssignmentId,
    );

    const cohortIds = report.cohorts.map(
      (item) => item.cohort.id,
    );

    if (cohortIds.length === 0) {
      return [];
    }

    const cohorts = await this.cohortRepository.find({
      where: cohortIds.map((id) => ({ id })),
      relations: {
        facility: true,
        mentor: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });

    return Promise.all(
      cohorts.map((cohort) =>
        this.mentorReportService.buildCohortReport(cohort),
      ),
    );
  }
}
