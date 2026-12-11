
import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { Cohort } from '../../../cohorts/entities/cohort.entity.js';
import { CohortMentee } from '../../../cohorts/entities/cohort-mentee.entity.js';
import { CohortModuleAssignment } from '../../../cohorts/cohort-module-assignments/entities/cohort-module-assignment.entity.js';

import { Progress } from '../../../progress/entities/progress.entity.js';
import { AssessmentAttempt } from '../../../modules/assessments/entities/assessment-attempt.entity.js';
import { ModuleAssessment } from '../../../modules/assessments/entities/module-assessment.entity.js';

import { ReportsService } from '../../reports/reports.service.js';
import { ProgressStatus } from '../../../progress/enums/progress-status.enum.js';

@Injectable()
export class MentorReportService {
  constructor(
    @InjectRepository(Cohort)
    private readonly cohortRepository: Repository<Cohort>,

    @InjectRepository(CohortMentee)
    private readonly cohortMenteeRepository: Repository<CohortMentee>,

    @InjectRepository(CohortModuleAssignment)
    private readonly assignmentRepository: Repository<CohortModuleAssignment>,

    @InjectRepository(Progress)
    private readonly progressRepository: Repository<Progress>,

    @InjectRepository(AssessmentAttempt)
    private readonly assessmentAttemptRepository: Repository<AssessmentAttempt>,

    @InjectRepository(ModuleAssessment)
    private readonly assessmentRepository: Repository<ModuleAssessment>,

    private readonly reportsService: ReportsService,
  ) {}

  /**
   * Return summary reports for cohorts owned by the authenticated mentor.
   */
  async getMyCohortReports(mentorId: string) {
    const cohorts = await this.cohortRepository.find({
      where: { mentorId },
      relations: {
        facility: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });

    const reports = await Promise.all(
      cohorts.map((cohort) => this.buildCohortReport(cohort)),
    );

    const metadata = this.reportsService.buildReportMetadata();

    return {
      generatedAt: metadata.generatedAt,
      metadata,
      mentorId,
      summary: {
        totalCohorts: reports.length,
        activeCohorts: reports.filter(
          (report) => report.cohort.status === 'ACTIVE',
        ).length,
        completedCohorts: reports.filter(
          (report) => report.cohort.status === 'COMPLETED',
        ).length,
        totalMentees: reports.reduce(
          (total, report) => total + report.summary.totalMentees,
          0,
        ),
        totalModules: reports.reduce(
          (total, report) => total + report.summary.totalModules,
          0,
        ),
        completedModules: reports.reduce(
          (total, report) => total + report.summary.completedModules,
          0,
        ),
        totalAssessmentAttempts: reports.reduce(
          (total, report) =>
            total + report.summary.totalAssessmentAttempts,
          0,
        ),
        passedAttempts: reports.reduce(
          (total, report) => total + report.summary.passedAttempts,
          0,
        ),
        failedAttempts: reports.reduce(
          (total, report) => total + report.summary.failedAttempts,
          0,
        ),
      },
      cohorts: reports.map((report) => ({
        cohort: report.cohort,
        summary: report.summary,
      })),
    };
  }

  /**
   * Return detailed reports for every cohort owned by the mentor.
   * Used when generating the mentor's combined Excel workbook.
   */
  async getMyDetailedCohortReports(mentorId: string) {
    const cohorts = await this.cohortRepository.find({
      where: { mentorId },
      relations: {
        facility: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });

    return Promise.all(
      cohorts.map((cohort) => this.buildCohortReport(cohort)),
    );
  }

  /**
   * Return a detailed report for one cohort owned by the mentor.
   * A cohort belonging to another mentor is deliberately reported as not found.
   */
  async getCohortReport(
    cohortId: string,
    mentorId: string,
  ) {
    const cohort = await this.cohortRepository.findOne({
      where: {
        id: cohortId,
        mentorId,
      },
      relations: {
        facility: true,
      },
    });

    if (!cohort) {
      throw new NotFoundException('Cohort report not found');
    }

    return this.buildCohortReport(cohort);
  }

  /**
   * Build the complete report for one cohort.
   */
  async buildCohortReport(cohort: Cohort) {
    const memberships = await this.cohortMenteeRepository.find({
      where: {
        cohortId: cohort.id,
      },
      relations: {
        mentee: true,
      },
      order: {
        assignedAt: 'ASC',
      },
    });

    const assignments = await this.assignmentRepository.find({
      where: {
        cohortId: cohort.id,
      },
      relations: {
        trainingModule: true,
      },
      order: {
        assignedAt: 'ASC',
      },
    });

    const menteeIds = memberships.map(
      (membership) => membership.menteeId,
    );

    const assignmentIds = assignments.map(
      (assignment) => assignment.id,
    );

    const progressRecords =
      menteeIds.length > 0 && assignmentIds.length > 0
        ? await this.progressRepository.find({
            where: {
              menteeId: In(menteeIds),
              assignmentId: In(assignmentIds),
            },
            relations: {
              assignment: {
                trainingModule: true,
              },
            },
            order: {
              createdAt: 'ASC',
            },
          })
        : [];

    const progressIds = progressRecords.map(
      (progress) => progress.id,
    );

    const attempts = progressIds.length
      ? await this.assessmentAttemptRepository.find({
          where: {
            progressId: In(progressIds),
          },
          order: {
            attemptNumber: 'ASC',
          },
        })
      : [];

    const assessmentIds = [
      ...new Set(
        attempts.map((attempt) => attempt.assessmentId),
      ),
    ];

    const assessments = assessmentIds.length
      ? await this.assessmentRepository.find({
          where: {
            id: In(assessmentIds),
          },
        })
      : [];

    const assessmentMap = new Map(
      assessments.map((assessment) => [
        assessment.id,
        assessment,
      ]),
    );

    const attemptsByProgress = new Map<
      string,
      typeof attempts
    >();

    for (const attempt of attempts) {
      const existing =
        attemptsByProgress.get(attempt.progressId) ?? [];

      existing.push(attempt);

      attemptsByProgress.set(
        attempt.progressId,
        existing,
      );
    }

    const mentees = memberships.map((membership) => {
      const menteeProgress = progressRecords.filter(
        (progress) =>
          progress.menteeId === membership.menteeId,
      );

      const modules = menteeProgress.map((progress) => {
        const moduleAttempts =
          attemptsByProgress.get(progress.id) ?? [];

        return {
          progressId: progress.id,
          assignmentId: progress.assignmentId,

          module: progress.assignment?.trainingModule
            ? {
                id: progress.assignment.trainingModule.id,
                title: progress.assignment.trainingModule.title,
                description:
                  progress.assignment.trainingModule.description,
                status: progress.assignment.trainingModule.status,
              }
            : null,

          progressPercentage: Number(
            progress.progressPercentage ?? 0,
          ),

          status: progress.status,
          startedAt: progress.startedAt,
          completedAt: progress.completedAt,

          assessments: moduleAttempts.map((attempt) => {
            const assessment = assessmentMap.get(
              attempt.assessmentId,
            );

            return {
              id: attempt.id,
              assessmentId: attempt.assessmentId,
              title: assessment?.title ?? null,
              type: assessment?.type ?? null,
              attemptNumber: attempt.attemptNumber,
              score: attempt.score,
              passMark: attempt.passMark,
              status: attempt.status,
              startedAt: attempt.startedAt,
              submittedAt: attempt.submittedAt,
            };
          }),
        };
      });

      const menteeAttempts = modules.flatMap(
        (module) => module.assessments,
      );

      return {
        id: membership.mentee.id,
        firstName: membership.mentee.firstName,
        lastName: membership.mentee.lastName,
        fullName: `${membership.mentee.firstName} ${membership.mentee.lastName}`,
        email: membership.mentee.email,
        phoneNumber: membership.mentee.phoneNumber,
        accountStatus: membership.mentee.status,

        membership: {
          id: membership.id,
          status: membership.status,
          assignedAt: membership.assignedAt,
          completedAt: membership.completedAt,
          pausedAt: membership.pausedAt,
          resumedAt: membership.resumedAt,
          transferredAt: membership.transferredAt,
          removedAt: membership.removedAt,
        },

        summary: {
          totalModules: modules.length,

          completedModules: modules.filter(
            (module) => module.status === ProgressStatus.COMPLETED,
          ).length,

          inProgressModules: modules.filter(
            (module) => module.status === ProgressStatus.IN_PROGRESS,
          ).length,

          notStartedModules: modules.filter(
            (module) => module.status === ProgressStatus.NOT_STARTED,
          ).length,

          averageProgressPercentage:
            this.reportsService.calculatePercentage(
              modules.reduce(
                (total, module) =>
                  total + module.progressPercentage,
                0,
              ),
              modules.length,
              2,
            ),

          totalAssessmentAttempts: menteeAttempts.length,

          passedAttempts: menteeAttempts.filter(
            (attempt) => attempt.status === 'PASSED',
          ).length,

          failedAttempts: menteeAttempts.filter(
            (attempt) => attempt.status === 'FAILED',
          ).length,
        },

        modules,
      };
    });

    const totalProgress =
      this.reportsService.calculatePercentage(
        progressRecords.reduce(
          (total, progress) =>
            total + Number(progress.progressPercentage ?? 0),
          0,
        ),
        progressRecords.length,
        2,
      );

    const metadata =
      this.reportsService.buildReportMetadata();

    return {
      generatedAt: metadata.generatedAt,
      metadata,

      cohort: {
        id: cohort.id,
        name: cohort.name,
        description: cohort.description,
        status: cohort.status,
        startDate: cohort.startDate,
        endDate: cohort.endDate,
        createdAt: cohort.createdAt,
      },

      facility: cohort.facility
        ? {
            id: cohort.facility.id,
            name: cohort.facility.name,
            mflCode: cohort.facility.mflCode,
            level: cohort.facility.level,
            isActive: cohort.facility.isActive,
          }
        : null,

      summary: {
        totalMentees: memberships.length,

        activeMentees: memberships.filter(
          (membership) => membership.status === 'ACTIVE',
        ).length,

        completedMentees: memberships.filter(
          (membership) => membership.status === 'COMPLETED',
        ).length,

        pausedMentees: memberships.filter(
          (membership) => membership.status === 'PAUSED',
        ).length,

        transferredMentees: memberships.filter(
          (membership) => membership.status === 'TRANSFERRED',
        ).length,

        removedMentees: memberships.filter(
          (membership) => membership.status === 'REMOVED',
        ).length,

        totalModules: assignments.length,
        totalProgressRecords: progressRecords.length,
        averageProgressPercentage: totalProgress,

        completedModules: progressRecords.filter(
          (progress) => progress.status === ProgressStatus.COMPLETED,
        ).length,

        inProgressModules: progressRecords.filter(
          (progress) => progress.status === ProgressStatus.IN_PROGRESS,
        ).length,

        notStartedModules: progressRecords.filter(
          (progress) => progress.status === ProgressStatus.NOT_STARTED,
        ).length,

        totalAssessmentAttempts: attempts.length,

        passedAttempts: attempts.filter(
          (attempt) => attempt.status === 'PASSED',
        ).length,

        failedAttempts: attempts.filter(
          (attempt) => attempt.status === 'FAILED',
        ).length,
      },

      assignedModules: assignments.map((assignment) => ({
        assignmentId: assignment.id,
        assignedAt: assignment.assignedAt,
        module: {
          id: assignment.trainingModule.id,
          title: assignment.trainingModule.title,
          description: assignment.trainingModule.description,
          status: assignment.trainingModule.status,
        },
      })),

      mentees,
    };
  }
}
