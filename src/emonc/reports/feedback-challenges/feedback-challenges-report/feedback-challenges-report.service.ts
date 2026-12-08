
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  IsNull,
  LessThanOrEqual,
  ObjectLiteral,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';

import { Feedback } from '../../../feedback/entities/feedback.entity.js';
import { Challenge } from '../../../feedback/challenges/entities/challenge.entity.js';
import { ChallengeAction } from '../../../feedback/challenges/actions/entities/challenge-action.entity.js';

import { County } from '../../../../locations/counties/entities/county.entity.js';

import { UserOrganizationAssignment } from '../../../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';
import { UserRoleAssignment } from '../../../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';

import { OrganizationLevel } from '../../../../shared/user-organization-assignments/enum/organization-level.enum.js';
import { SystemModule } from '../../../../shared/rbac/enum/system-module.enum.js';
import { RoleScopeType } from '../../../../shared/rbac/enum/role-scope-type.enum.js';
import { AccountStatus } from '../../../../shared/users/enum/users.enum.js';

import {
  ReportsService,
  ReportDateFilter,
} from '../../reports/reports.service.js';

@Injectable()
export class FeedbackChallengesReportService {
  constructor(
    @InjectRepository(Feedback)
    private readonly feedbackRepository: Repository<Feedback>,

    @InjectRepository(Challenge)
    private readonly challengeRepository: Repository<Challenge>,

    @InjectRepository(ChallengeAction)
    private readonly challengeActionRepository: Repository<ChallengeAction>,

    @InjectRepository(County)
    private readonly countyRepository: Repository<County>,

    @InjectRepository(UserOrganizationAssignment)
    private readonly userOrganizationAssignmentRepository: Repository<UserOrganizationAssignment>,

    @InjectRepository(UserRoleAssignment)
    private readonly userRoleAssignmentRepository: Repository<UserRoleAssignment>,

    private readonly reportsService: ReportsService,
  ) {}

  /**
   * Validate the County Mentor RH's active county assignment
   * and matching EMONC role.
   */
  private async getAuthorizedCounty(
    userId: string,
    organizationAssignmentId: string,
  ) {
    if (!organizationAssignmentId?.trim()) {
      throw new ForbiddenException(
        'The x-organization-assignment-id header is required.',
      );
    }

    const now = new Date();

    const assignment =
      await this.userOrganizationAssignmentRepository.findOne({
        where: {
          id: organizationAssignmentId,
          userId,
          level: OrganizationLevel.COUNTY,
          endDate: IsNull(),
          startDate: LessThanOrEqual(now),
        },
      });

    if (!assignment?.countyId) {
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

    return { assignment, county };
  }

  /**
   * Validate an active programme-wide EMONC Program Lead.
   */
  private async validateProgramLead(
    userId: string,
  ): Promise<void> {
    const now = new Date();

    const assignment = await this.userRoleAssignmentRepository
      .createQueryBuilder('assignment')
      .innerJoin('assignment.role', 'role')
      .innerJoin('assignment.user', 'user')
      .where('assignment.userId = :userId', { userId })
      .andWhere(
        'assignment.organizationAssignmentId IS NULL',
      )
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
   * Apply shared date filtering to a query.
   */
  private applyCreatedAtFilter<
    T extends ObjectLiteral,
  >(
    query: SelectQueryBuilder<T>,
    alias: string,
    filter?: ReportDateFilter,
  ): SelectQueryBuilder<T> {
    if (filter) {
      this.reportsService.applyDateFilter(
        query,
        alias,
        'createdAt',
        filter,
      );
    }

    return query;
  }

  /**
   * Base feedback query.
   */
  private buildFeedbackQuery(
    countyId?: string,
    filter?: ReportDateFilter,
  ): SelectQueryBuilder<Feedback> {
    const query = this.feedbackRepository
      .createQueryBuilder('feedback')
      .innerJoin('feedback.cohort', 'cohort')
      .innerJoin('cohort.facility', 'facility')
      .innerJoin('facility.subCounty', 'subCounty')
      .innerJoin('subCounty.county', 'county')
      .innerJoin(
        'feedback.trainingModule',
        'trainingModule',
      );

    if (countyId) {
      query.andWhere('county.id = :countyId', {
        countyId,
      });
    }

    return this.applyCreatedAtFilter(
      query,
      'feedback',
      filter,
    );
  }

  /**
   * Base challenge query.
   */
  private buildChallengeQuery(
    countyId?: string,
    filter?: ReportDateFilter,
  ): SelectQueryBuilder<Challenge> {
    const query = this.challengeRepository
      .createQueryBuilder('challenge')
      .innerJoin('challenge.facility', 'facility')
      .innerJoin('facility.subCounty', 'subCounty')
      .innerJoin('subCounty.county', 'county')
      .leftJoin('challenge.cohort', 'cohort')
      .leftJoin(
        'challenge.trainingModule',
        'trainingModule',
      );

    if (countyId) {
      query.andWhere('county.id = :countyId', {
        countyId,
      });
    }

    return this.applyCreatedAtFilter(
      query,
      'challenge',
      filter,
    );
  }

  /**
   * Base challenge-action query.
   */
  private buildChallengeActionQuery(
    countyId?: string,
    filter?: ReportDateFilter,
  ): SelectQueryBuilder<ChallengeAction> {
    const query = this.challengeActionRepository
      .createQueryBuilder('action')
      .innerJoin('action.challenge', 'challenge')
      .innerJoin('challenge.facility', 'facility')
      .innerJoin('facility.subCounty', 'subCounty')
      .innerJoin('subCounty.county', 'county');

    if (countyId) {
      query.andWhere('county.id = :countyId', {
        countyId,
      });
    }

    return this.applyCreatedAtFilter(
      query,
      'action',
      filter,
    );
  }

  /**
   * Return grouped counts for a report query.
   */
  private async getGroupedCounts(
    query: SelectQueryBuilder<any>,
    entityAlias: string,
    field: string,
    label: string,
  ) {
    const rows = await query
      .clone()
      .select(field, 'label')
      .addSelect(
        `COUNT(${entityAlias}.id)`,
        'count',
      )
      .groupBy(field)
      .orderBy('count', 'DESC')
      .getRawMany();

    return rows.map((row) => ({
      [label]: row.label ?? 'UNSPECIFIED',
      count: Number(row.count ?? 0),
    }));
  }

  /**
   * Return daily record counts.
   */
  private async getDailyTrend(
    query: SelectQueryBuilder<any>,
    entityAlias: string,
  ) {
    const rows = await query
      .clone()
      .select(
        `DATE(${entityAlias}.createdAt)`,
        'date',
      )
      .addSelect(
        `COUNT(${entityAlias}.id)`,
        'count',
      )
      .groupBy(`DATE(${entityAlias}.createdAt)`)
      .orderBy('date', 'ASC')
      .getRawMany();

    return rows.map((row) => ({
      date: row.date,
      count: Number(row.count ?? 0),
    }));
  }

  /**
   * Build feedback reporting data.
   */
  private async buildFeedbackReport(
    countyId?: string,
    filter?: ReportDateFilter,
  ) {
    const query = this.buildFeedbackQuery(
      countyId,
      filter,
    );

    const [
      totalFeedback,
      reviewedFeedback,
      statusBreakdown,
      categoryBreakdown,
      countyBreakdown,
      facilityBreakdown,
      cohortBreakdown,
      moduleBreakdown,
      trend,
    ] = await Promise.all([
      query.clone().getCount(),

      query
        .clone()
        .andWhere('feedback.reviewedAt IS NOT NULL')
        .getCount(),

      this.getGroupedCounts(
        query,
        'feedback',
        'feedback.status',
        'status',
      ),

      this.getGroupedCounts(
        query,
        'feedback',
        'feedback.category',
        'category',
      ),

      this.getGroupedCounts(
        query,
        'feedback',
        'county.name',
        'county',
      ),

      this.getGroupedCounts(
        query,
        'feedback',
        'facility.name',
        'facility',
      ),

      this.getGroupedCounts(
        query,
        'feedback',
        'cohort.id',
        'cohortId',
      ),

      this.getGroupedCounts(
        query,
        'feedback',
        'trainingModule.title',
        'module',
      ),

      this.getDailyTrend(query, 'feedback'),
    ]);

    return {
      summary: {
        totalFeedback,
        reviewedFeedback,
        pendingReview:
          totalFeedback - reviewedFeedback,
        reviewRatePercentage:
          this.reportsService.calculatePercentage(
            reviewedFeedback,
            totalFeedback,
            2,
          ),
      },

      breakdowns: {
        byStatus: statusBreakdown,
        byCategory: categoryBreakdown,
        byCounty: countyBreakdown,
        byFacility: facilityBreakdown,
        byCohort: cohortBreakdown,
        byModule: moduleBreakdown,
      },

      trend,
    };
  }

  /**
   * Build challenge reporting data.
   */
  private async buildChallengeReport(
    countyId?: string,
    filter?: ReportDateFilter,
  ) {
    const query = this.buildChallengeQuery(
      countyId,
      filter,
    );

    const [
      totalChallenges,
      reviewedChallenges,
      resolvedChallenges,
      statusBreakdown,
      categoryBreakdown,
      priorityBreakdown,
      countyBreakdown,
      facilityBreakdown,
      cohortBreakdown,
      moduleBreakdown,
      trend,
    ] = await Promise.all([
      query.clone().getCount(),

      query
        .clone()
        .andWhere('challenge.reviewedAt IS NOT NULL')
        .getCount(),

      query
        .clone()
        .andWhere('challenge.resolvedAt IS NOT NULL')
        .getCount(),

      this.getGroupedCounts(
        query,
        'challenge',
        'challenge.status',
        'status',
      ),

      this.getGroupedCounts(
        query,
        'challenge',
        'challenge.category',
        'category',
      ),

      this.getGroupedCounts(
        query,
        'challenge',
        'challenge.priority',
        'priority',
      ),

      this.getGroupedCounts(
        query,
        'challenge',
        'county.name',
        'county',
      ),

      this.getGroupedCounts(
        query,
        'challenge',
        'facility.name',
        'facility',
      ),

      this.getGroupedCounts(
        query,
        'challenge',
        'cohort.id',
        'cohortId',
      ),

      this.getGroupedCounts(
        query,
        'challenge',
        'trainingModule.title',
        'module',
      ),

      this.getDailyTrend(query, 'challenge'),
    ]);

    return {
      summary: {
        totalChallenges,
        reviewedChallenges,
        pendingReview:
          totalChallenges - reviewedChallenges,
        resolvedChallenges,
        unresolvedChallenges:
          totalChallenges - resolvedChallenges,
        reviewRatePercentage:
          this.reportsService.calculatePercentage(
            reviewedChallenges,
            totalChallenges,
            2,
          ),
        resolutionRatePercentage:
          this.reportsService.calculatePercentage(
            resolvedChallenges,
            totalChallenges,
            2,
          ),
      },

      breakdowns: {
        byStatus: statusBreakdown,
        byCategory: categoryBreakdown,
        byPriority: priorityBreakdown,
        byCounty: countyBreakdown,
        byFacility: facilityBreakdown,
        byCohort: cohortBreakdown,
        byModule: moduleBreakdown,
      },

      trend,
    };
  }

  /**
   * Build challenge-action reporting data.
   */
  private async buildChallengeActionReport(
    countyId?: string,
    filter?: ReportDateFilter,
  ) {
    const query = this.buildChallengeActionQuery(
      countyId,
      filter,
    );

    const [
      totalActions,
      submittedActions,
      verifiedActions,
      overdueActions,
      statusBreakdown,
    ] = await Promise.all([
      query.clone().getCount(),

      query
        .clone()
        .andWhere('action.submittedAt IS NOT NULL')
        .getCount(),

      query
        .clone()
        .andWhere('action.verifiedAt IS NOT NULL')
        .getCount(),

      query
        .clone()
        .andWhere('action.dueDate < CURDATE()')
        .andWhere('action.verifiedAt IS NULL')
        .getCount(),

      this.getGroupedCounts(
        query,
        'action',
        'action.status',
        'status',
      ),
    ]);

    return {
      summary: {
        totalActions,
        submittedActions,
        verifiedActions,
        pendingVerification:
          submittedActions - verifiedActions,
        overdueActions,
        unsubmittedActions:
          totalActions - submittedActions,
      },

      breakdowns: {
        byStatus: statusBreakdown,
      },
    };
  }

  /**
   * Build the complete combined report.
   */
  private async buildReport(
    countyId?: string,
    filter?: ReportDateFilter,
  ) {
    const [feedback, challenges, challengeActions] =
      await Promise.all([
        this.buildFeedbackReport(countyId, filter),
        this.buildChallengeReport(countyId, filter),
        this.buildChallengeActionReport(countyId, filter),
      ]);

    const metadata =
      this.reportsService.buildReportMetadata(filter);

    return {
      generatedAt: metadata.generatedAt,
      metadata,
      scope: countyId ? 'COUNTY' : 'PROGRAMME',

      summary: {
        totalFeedback: feedback.summary.totalFeedback,
        totalChallenges:
          challenges.summary.totalChallenges,
        totalChallengeActions:
          challengeActions.summary.totalActions,
        pendingFeedbackReview:
          feedback.summary.pendingReview,
        pendingChallengeReview:
          challenges.summary.pendingReview,
        unresolvedChallenges:
          challenges.summary.unresolvedChallenges,
        overdueChallengeActions:
          challengeActions.summary.overdueActions,
      },

      feedback,
      challenges,
      challengeActions,
    };
  }

  // ---------------------------------------------------------
  // COUNTY MENTOR RH REPORTS
  // ---------------------------------------------------------

  async getCountyFeedbackChallengesReport(
    userId: string,
    organizationAssignmentId: string,
    filter?: ReportDateFilter,
  ) {
    const { county } = await this.getAuthorizedCounty(
      userId,
      organizationAssignmentId,
    );

    return {
      ...(await this.buildReport(county.id, filter)),
      county: {
        id: county.id,
        name: county.name,
        code: county.code,
      },
    };
  }

  async getCountyFeedbackReport(
    userId: string,
    organizationAssignmentId: string,
    filter?: ReportDateFilter,
  ) {
    const { county } = await this.getAuthorizedCounty(
      userId,
      organizationAssignmentId,
    );

    const feedback = await this.buildFeedbackReport(
      county.id,
      filter,
    );

    const metadata =
      this.reportsService.buildReportMetadata(filter);

    return {
      generatedAt: metadata.generatedAt,
      metadata,

      county: {
        id: county.id,
        name: county.name,
        code: county.code,
      },

      feedback,
    };
  }

  async getCountyChallengeReport(
    userId: string,
    organizationAssignmentId: string,
    filter?: ReportDateFilter,
  ) {
    const { county } = await this.getAuthorizedCounty(
      userId,
      organizationAssignmentId,
    );

    const [challenges, challengeActions] =
      await Promise.all([
        this.buildChallengeReport(county.id, filter),
        this.buildChallengeActionReport(
          county.id,
          filter,
        ),
      ]);

    const metadata =
      this.reportsService.buildReportMetadata(filter);

    return {
      generatedAt: metadata.generatedAt,
      metadata,

      county: {
        id: county.id,
        name: county.name,
        code: county.code,
      },

      challenges,
      challengeActions,
    };
  }

  // ---------------------------------------------------------
  // PROGRAM LEAD REPORTS
  // ---------------------------------------------------------

  async getProgramFeedbackChallengesReport(
    userId: string,
    filter?: ReportDateFilter,
  ) {
    await this.validateProgramLead(userId);

    return this.buildReport(undefined, filter);
  }

  async getProgramFeedbackReport(
    userId: string,
    filter?: ReportDateFilter,
  ) {
    await this.validateProgramLead(userId);

    const feedback = await this.buildFeedbackReport(
      undefined,
      filter,
    );

    const metadata =
      this.reportsService.buildReportMetadata(filter);

    return {
      generatedAt: metadata.generatedAt,
      metadata,
      feedback,
    };
  }

  async getProgramChallengeReport(
    userId: string,
    filter?: ReportDateFilter,
  ) {
    await this.validateProgramLead(userId);

    const [challenges, challengeActions] =
      await Promise.all([
        this.buildChallengeReport(undefined, filter),
        this.buildChallengeActionReport(
          undefined,
          filter,
        ),
      ]);

    const metadata =
      this.reportsService.buildReportMetadata(filter);

    return {
      generatedAt: metadata.generatedAt,
      metadata,
      challenges,
      challengeActions,
    };
  }
}
