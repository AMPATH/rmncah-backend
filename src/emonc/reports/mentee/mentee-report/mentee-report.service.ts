
import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { User } from '../../../../shared/users/entities/user.entity.js';

import { CohortMentee } from '../../../cohorts/entities/cohort-mentee.entity.js';

import { Progress } from '../../../progress/entities/progress.entity.js';
import { SectionProgress } from '../../../progress/entities/section-progress.entity.js';
import { LearningMaterialProgress } from '../../../progress/entities/learning-material-progress.entity.js';

import { ModuleAssessment } from '../../../modules/assessments/entities/module-assessment.entity.js';
import { AssessmentAttempt } from '../../../modules/assessments/entities/assessment-attempt.entity.js';

import { ReportsService } from '../../reports/reports.service.js';
import { ReportQueryDto } from '../../dto/report-query.dto.js';

@Injectable()
export class MenteeReportService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(CohortMentee)
    private readonly cohortMenteeRepository: Repository<CohortMentee>,

    @InjectRepository(Progress)
    private readonly progressRepository: Repository<Progress>,

    @InjectRepository(SectionProgress)
    private readonly sectionProgressRepository: Repository<SectionProgress>,

    @InjectRepository(LearningMaterialProgress)
    private readonly learningMaterialProgressRepository: Repository<LearningMaterialProgress>,

    @InjectRepository(ModuleAssessment)
    private readonly assessmentRepository: Repository<ModuleAssessment>,

    @InjectRepository(AssessmentAttempt)
    private readonly assessmentAttemptRepository: Repository<AssessmentAttempt>,

    private readonly reportsService: ReportsService,
  ) {}

  async getMenteeReport(
    menteeId: string,
    filters: ReportQueryDto = {},
  ) {
    const mentee = await this.userRepository.findOne({
      where: { id: menteeId },
    });

    if (!mentee) {
      throw new NotFoundException(
        'Mentee account was not found',
      );
    }

    const memberships = await this.cohortMenteeRepository.find({
      where: { menteeId },
      relations: {
        cohort: true,
      },
      order: {
        assignedAt: 'DESC',
      },
    });

    const progressQuery = this.progressRepository
      .createQueryBuilder('progress')
      .leftJoinAndSelect(
        'progress.assignment',
        'assignment',
      )
      .leftJoinAndSelect(
        'assignment.cohort',
        'cohort',
      )
      .leftJoinAndSelect(
        'assignment.trainingModule',
        'trainingModule',
      )
      .where('progress.menteeId = :menteeId', {
        menteeId,
      })
      .orderBy('progress.createdAt', 'ASC');

    if (filters.search?.trim()) {
      progressQuery.andWhere(
        `(
          trainingModule.title LIKE :search
          OR cohort.name LIKE :search
        )`,
        {
          search: `%${filters.search.trim()}%`,
        },
      );
    }

    this.reportsService.applyDateFilter(
      progressQuery,
      'progress',
      'createdAt',
      filters,
    );

    const paginatedProgress =
      await this.reportsService.paginateQuery(
        progressQuery,
        {
          page: filters.page,
          limit: filters.limit,
        },
        filters,
      );

    const progressRecords = paginatedProgress.data;

    const modules = await Promise.all(
      progressRecords.map(async (progress) => {
        const sectionProgressRecords =
          await this.sectionProgressRepository.find({
            where: {
              progressId: progress.id,
            },
            relations: {
              moduleSection: true,
            },
            order: {
              createdAt: 'ASC',
            },
          });

        const sectionProgressIds =
          sectionProgressRecords.map(
            (sectionProgress) => sectionProgress.id,
          );

        const materialProgressRecords =
          sectionProgressIds.length
            ? await this.learningMaterialProgressRepository.find({
                where: {
                  sectionProgressId: In(sectionProgressIds),
                },
                relations: {
                  learningMaterial: true,
                },
                order: {
                  createdAt: 'ASC',
                },
              })
            : [];

        const attempts =
          await this.assessmentAttemptRepository.find({
            where: {
              menteeId,
              progressId: progress.id,
            },
            order: {
              attemptNumber: 'ASC',
            },
          });

        const assessmentIds = [
          ...new Set(
            attempts.map(
              (attempt) => attempt.assessmentId,
            ),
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

        const sections = sectionProgressRecords.map(
          (sectionProgress) => {
            const materials = materialProgressRecords
              .filter(
                (materialProgress) =>
                  materialProgress.sectionProgressId ===
                  sectionProgress.id,
              )
              .map((materialProgress) => ({
                id: materialProgress.learningMaterialId,
                title:
                  materialProgress.learningMaterial?.title ??
                  null,
                type:
                  materialProgress.learningMaterial?.type ??
                  null,
                isRequired:
                  materialProgress.learningMaterial?.isRequired ??
                  null,
                status: materialProgress.status,
                watchedPercentage:
                  materialProgress.watchedPercentage,
                durationSeconds:
                  materialProgress.durationSeconds,
                lastPositionSeconds:
                  materialProgress.lastPositionSeconds,
                startedAt: materialProgress.startedAt,
                completedAt: materialProgress.completedAt,
              }));

            return {
              id: sectionProgress.moduleSectionId,
              title:
                sectionProgress.moduleSection?.title ?? null,
              description:
                sectionProgress.moduleSection?.description ??
                null,
              displayOrder:
                sectionProgress.moduleSection?.displayOrder ??
                null,
              status: sectionProgress.status,
              startedAt: sectionProgress.startedAt,
              completedAt: sectionProgress.completedAt,
              materials,
            };
          },
        );

        const assessmentAttempts = attempts.map(
          (attempt) => {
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
          },
        );

        return {
          progressId: progress.id,
          assignmentId: progress.assignmentId,

          cohort: progress.assignment?.cohort
            ? {
                id: progress.assignment.cohort.id,
                name: progress.assignment.cohort.name,
              }
            : null,

          module: progress.assignment?.trainingModule
            ? {
                id: progress.assignment.trainingModule.id,
                title:
                  progress.assignment.trainingModule.title,
                description:
                  progress.assignment.trainingModule.description,
                status:
                  progress.assignment.trainingModule.status,
              }
            : null,

          progressPercentage: progress.progressPercentage,
          status: progress.status,
          startedAt: progress.startedAt,
          completedAt: progress.completedAt,
          sections,
          assessments: assessmentAttempts,
        };
      }),
    );

    const completedModules = modules.filter(
      (module) => module.status === 'completed',
    ).length;

    const inProgressModules = modules.filter(
      (module) => module.status === 'in_progress',
    ).length;

    const notStartedModules = modules.filter(
      (module) => module.status === 'not_started',
    ).length;

    const totalProgress = modules.reduce(
      (total, module) =>
        total + Number(module.progressPercentage ?? 0),
      0,
    );

    const averageProgressPercentage = modules.length
      ? this.reportsService.calculatePercentage(
          totalProgress,
          modules.length,
          2,
        )
      : 0;

    const allAttempts = modules.flatMap(
      (module) => module.assessments,
    );

    const passedAttempts = allAttempts.filter(
      (attempt) => attempt.status === 'PASSED',
    ).length;

    const failedAttempts = allAttempts.filter(
      (attempt) => attempt.status === 'FAILED',
    ).length;

    return {
      generatedAt: paginatedProgress.metadata.generatedAt,

      metadata: paginatedProgress.metadata,

      mentee: {
        id: mentee.id,
        firstName: mentee.firstName,
        lastName: mentee.lastName,
        fullName: `${mentee.firstName} ${mentee.lastName}`,
        email: mentee.email,
        phoneNumber: mentee.phoneNumber,
        status: mentee.status,
      },

      cohortMemberships: memberships.map(
        (membership) => ({
          cohortId: membership.cohortId,
          cohortName: membership.cohort?.name ?? null,
          status: membership.status,
          assignedAt: membership.assignedAt,
          completedAt: membership.completedAt,
        }),
      ),

      summary: {
        totalModules: paginatedProgress.metadata.pagination?.total ?? 0,
        returnedModules: modules.length,
        completedModules,
        inProgressModules,
        notStartedModules,
        averageProgressPercentage,
        totalAssessmentAttempts: allAttempts.length,
        passedAttempts,
        failedAttempts,
      },

      modules,
    };
  }
}
