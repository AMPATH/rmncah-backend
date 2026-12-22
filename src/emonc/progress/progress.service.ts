import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';

import {
  DataSource,
  EntityManager,
  IsNull,
  Repository,
} from 'typeorm';

import { Progress } from './entities/progress.entity.js';
import { SectionProgress } from './entities/section-progress.entity.js';
import { LearningMaterialProgress } from './entities/learning-material-progress.entity.js';

import { CohortModuleAssignment } from '../cohorts/cohort-module-assignments/entities/cohort-module-assignment.entity.js';
import { CohortMentee } from '../cohorts/entities/cohort-mentee.entity.js';
import { CohortMembershipStatus } from '../cohorts/enum/cohorts.enum.js';

import { ModuleSection } from '../modules/module-sections/entities/module-section.entity.js';
import { LearningMaterial } from '../modules/learning-materials/entities/learning-material.entity.js';

import { ModuleAssessment } from '../modules/assessments/entities/module-assessment.entity.js';
import { AssessmentAttempt } from '../modules/assessments/entities/assessment-attempt.entity.js';

import { AssessmentType } from '../modules/assessments/enums/assessment-type.enum.js';
import { AttemptStatus } from '../modules/assessments/enums/attempt-status.enum.js';

import { LearningMaterialType } from '../modules/learning-materials/enums/learning-material-type.enum.js';

import { UserOrganizationAssignment } from '../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';

import {
  AccountStatus,
  OrganizationLevel,
} from '../../shared/users/enum/users.enum.js';

import { ProgressStatus } from './enums/progress-status.enum.js';
import { SectionProgressStatus } from './enums/section-progress-status.enum.js';
import { LearningMaterialProgressStatus } from './enums/learning-progress-status.enum.js';

import { AuditService } from '../../shared/audit/audit.service.js';
import { AuditAction } from '../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../shared/audit/enums/audit-module.enum.js';

@Injectable()
export class ProgressService {
  constructor(
    private readonly dataSource: DataSource,

    @InjectRepository(Progress)
    private readonly progressRepository: Repository<Progress>,

    private readonly audit: AuditService,
  ) {}

  /**
   * Initialize progress for one active mentee and one cohort-module
   * assignment.
   *
   * Transaction-aware and idempotent:
   * - Creates the parent Progress record only if missing.
   * - Creates missing SectionProgress records only.
   * - Creates missing LearningMaterialProgress records only.
   * - Preserves existing progress and assessment history.
   */
  async initializeMenteeAssignmentProgress(
    menteeId: string,
    assignmentId: string,
    manager: EntityManager,
  ): Promise<Progress> {
    const assignmentRepository =
      manager.getRepository(CohortModuleAssignment);
    const membershipRepository =
      manager.getRepository(CohortMentee);
    const sectionRepository =
      manager.getRepository(ModuleSection);
    const materialRepository =
      manager.getRepository(LearningMaterial);
    const progressRepository =
      manager.getRepository(Progress);
    const sectionProgressRepository =
      manager.getRepository(SectionProgress);
    const materialProgressRepository =
      manager.getRepository(LearningMaterialProgress);

    const assignment = await assignmentRepository.findOne({
      where: { id: assignmentId },
    });

    if (!assignment) {
      throw new NotFoundException(
        'Cohort module assignment not found.',
      );
    }

    const membership = await membershipRepository.findOne({
      where: {
        cohortId: assignment.cohortId,
        menteeId,
        status: CohortMembershipStatus.ACTIVE,
      },
      relations: { mentee: true },
    });

    if (!membership) {
      throw new BadRequestException(
        'Mentee is not an active member of this cohort.',
      );
    }

    if (
      !membership.mentee ||
      membership.mentee.status !== AccountStatus.ACTIVE ||
      membership.mentee.deletedAt
    ) {
      throw new BadRequestException(
        'Mentee account is not active.',
      );
    }

    const sections = await sectionRepository.find({
      where: {
        trainingModuleId: assignment.trainingModuleId,
        isActive: true,
      },
      order: { displayOrder: 'ASC' },
    });

    const materials = await materialRepository.find({
      where: {
        trainingModuleId: assignment.trainingModuleId,
        isActive: true,
      },
    });

    await progressRepository
      .createQueryBuilder()
      .insert()
      .into(Progress)
      .values({
        menteeId,
        assignmentId,
        progressPercentage: 0,
        status: ProgressStatus.NOT_STARTED,
        startedAt: null,
        completedAt: null,
      })
      .orIgnore()
      .execute();

    const progress = await progressRepository.findOne({
      where: { menteeId, assignmentId },
      lock: { mode: 'pessimistic_write' },
    });

    if (!progress) {
      throw new Error(
        `Unable to retrieve progress for mentee ${menteeId} and assignment ${assignmentId}.`,
      );
    }

    const existingSectionProgress =
      await sectionProgressRepository.find({
        where: { progressId: progress.id },
        lock: { mode: 'pessimistic_write' },
      });

    const existingSectionIds = new Set(
      existingSectionProgress.map(
        (record) => record.moduleSectionId,
      ),
    );

    const missingSectionProgress = sections
      .filter((section) => !existingSectionIds.has(section.id))
      .map((section) =>
        sectionProgressRepository.create({
          progressId: progress.id,
          moduleSectionId: section.id,
          status: SectionProgressStatus.NOT_STARTED,
          startedAt: null,
          contentCompletedAt: null,
          completedAt: null,
        }),
      );

    if (missingSectionProgress.length > 0) {
      await sectionProgressRepository.save(
        missingSectionProgress,
      );
    }

    const existingMaterialProgress =
      await materialProgressRepository.find({
        where: { progressId: progress.id },
        lock: { mode: 'pessimistic_write' },
      });

    const existingMaterialIds = new Set(
      existingMaterialProgress.map(
        (record) => record.learningMaterialId,
      ),
    );

    const missingMaterialProgress = materials
      .filter((material) => !existingMaterialIds.has(material.id))
      .map((material) =>
        materialProgressRepository.create({
          progressId: progress.id,
          learningMaterialId: material.id,
          watchedPercentage: 0,
          durationSeconds: material.durationSeconds ?? null,
          lastPositionSeconds: 0,
          status: LearningMaterialProgressStatus.NOT_STARTED,
          startedAt: null,
          completedAt: null,
        }),
      );

    if (missingMaterialProgress.length > 0) {
      await materialProgressRepository.save(
        missingMaterialProgress,
      );
    }

    return progress;
  }

  /**
   * Initialize progress for all active mentees when a module
   * is assigned to a cohort.
   */
  async initializeAssignmentProgress(assignmentId: string) {
    return this.dataSource.transaction(async (manager) => {
      const assignmentRepository =
        manager.getRepository(CohortModuleAssignment);
      const menteeRepository =
        manager.getRepository(CohortMentee);
      const progressRepository =
        manager.getRepository(Progress);

      const assignment = await assignmentRepository.findOne({
        where: { id: assignmentId },
      });

      if (!assignment) {
        throw new NotFoundException(
          'Cohort module assignment not found.',
        );
      }

      const memberships = await menteeRepository
        .createQueryBuilder('membership')
        .innerJoinAndSelect('membership.mentee', 'mentee')
        .where('membership.cohortId = :cohortId', {
          cohortId: assignment.cohortId,
        })
        .andWhere('membership.status = :membershipStatus', {
          membershipStatus: CohortMembershipStatus.ACTIVE,
        })
        .andWhere('mentee.status = :accountStatus', {
          accountStatus: AccountStatus.ACTIVE,
        })
        .andWhere('mentee.deletedAt IS NULL')
        .getMany();

      const initializedMenteeIds: string[] = [];
      const existingMenteeIds: string[] = [];

      for (const membership of memberships) {
        const existingProgress =
          await progressRepository.findOne({
            where: {
              menteeId: membership.menteeId,
              assignmentId,
            },
          });

        await this.initializeMenteeAssignmentProgress(
          membership.menteeId,
          assignmentId,
          manager,
        );

        if (existingProgress) {
          existingMenteeIds.push(membership.menteeId);
        } else {
          initializedMenteeIds.push(membership.menteeId);
        }
      }

      return {
        message: 'Mentee progress initialization completed.',
        assignmentId,
        totalActiveMentees: memberships.length,
        initializedCount: initializedMenteeIds.length,
        skippedCount: existingMenteeIds.length,
        initializedMenteeIds,
      };
    });
  }

  /**
   * Enforce sequential section unlocking.
   *
   * The first active section is unlocked automatically.
   * Every subsequent section requires all preceding active
   * sections to be completed.
   */
  async assertSectionUnlocked(
    menteeId: string,
    progressId: string,
    moduleSectionId: string,
    manager?: EntityManager,
  ): Promise<void> {
    const progressRepository = manager
      ? manager.getRepository(Progress)
      : this.progressRepository;

    const sectionRepository = manager
      ? manager.getRepository(ModuleSection)
      : this.dataSource.getRepository(ModuleSection);

    const sectionProgressRepository = manager
      ? manager.getRepository(SectionProgress)
      : this.dataSource.getRepository(SectionProgress);

    const progress = await progressRepository.findOne({
      where: { id: progressId, menteeId },
      relations: { assignment: true },
    });

    if (!progress) {
      throw new NotFoundException(
        'Mentee progress record not found.',
      );
    }

    const membership = await (
      manager ?? this.dataSource.manager
    )
      .getRepository(CohortMentee)
      .findOne({
        where: {
          menteeId,
          cohortId: progress.assignment.cohortId,
          status: CohortMembershipStatus.ACTIVE,
        },
      });

    if (!membership) {
      throw new ForbiddenException(
        'You do not have an active membership for this cohort learning assignment.',
      );
    }

    const requestedSection = await sectionRepository.findOne({
      where: { id: moduleSectionId, isActive: true },
    });

    if (!requestedSection) {
      throw new NotFoundException(
        'Active module section not found.',
      );
    }

    if (
      requestedSection.trainingModuleId !==
      progress.assignment.trainingModuleId
    ) {
      throw new ForbiddenException(
        'This section does not belong to your assigned training module.',
      );
    }

    const sections = await sectionRepository.find({
      where: {
        trainingModuleId: requestedSection.trainingModuleId,
        isActive: true,
      },
      order: { displayOrder: 'ASC' },
    });

    const sectionProgressRecords =
      await sectionProgressRepository.find({
        where: { progressId },
      });

    const sectionProgressBySectionId = new Map<
      string,
      SectionProgress
    >(
      sectionProgressRecords.map((record) => [
        record.moduleSectionId,
        record,
      ]),
    );

    let previousSectionsCompleted = true;

    for (let index = 0; index < sections.length; index += 1) {
      const section = sections[index];

      const isUnlocked =
        index === 0 || previousSectionsCompleted;

      if (section.id === moduleSectionId) {
        if (!isUnlocked) {
          throw new ForbiddenException(
            'This section is locked. Complete the previous section before accessing it.',
          );
        }

        return;
      }

      const previousProgress =
        sectionProgressBySectionId.get(section.id);

      if (
        previousProgress?.status !==
        SectionProgressStatus.COMPLETED
      ) {
        previousSectionsCompleted = false;
      }
    }

    throw new NotFoundException(
      'Section does not belong to this module progress.',
    );
  }

  /**
   * A section quiz is available only after the mentee
   * has completed that section's written content.
   */
  async assertSectionQuizAvailable(
    menteeId: string,
    progressId: string,
    moduleSectionId: string,
  ): Promise<void> {
    await this.assertSectionUnlocked(
      menteeId,
      progressId,
      moduleSectionId,
    );

    const sectionProgress =
      await this.dataSource
        .getRepository(SectionProgress)
        .findOne({
          where: { progressId, moduleSectionId },
        });

    if (!sectionProgress) {
      throw new NotFoundException(
        'Section progress record not found.',
      );
    }

    if (!sectionProgress.contentCompletedAt) {
      throw new ForbiddenException(
        'Complete the section content before attempting its quiz.',
      );
    }
  }

  /**
   * A final examination is available only after
   * all active sections in the assigned module
   * have been completed.
   */
  async assertExamAvailable(
    menteeId: string,
    progressId: string,
  ): Promise<void> {
    const progress = await this.progressRepository.findOne({
      where: {
        id: progressId,
        menteeId,
      },
      relations: {
        assignment: true,
      },
    });

    if (!progress) {
      throw new NotFoundException(
        'Mentee progress record not found.',
      );
    }

    const membership = await this.dataSource
      .getRepository(CohortMentee)
      .findOne({
        where: {
          menteeId,
          cohortId: progress.assignment.cohortId,
          status: CohortMembershipStatus.ACTIVE,
        },
      });

    if (!membership) {
      throw new ForbiddenException(
        'You do not have an active membership for this cohort learning assignment.',
      );
    }

    const sections = await this.dataSource
      .getRepository(ModuleSection)
      .find({
        where: {
          trainingModuleId:
            progress.assignment.trainingModuleId,
          isActive: true,
        },
        order: {
          displayOrder: 'ASC',
        },
      });

    if (sections.length === 0) {
      throw new ForbiddenException(
        'The final examination is unavailable because the module has no active sections.',
      );
    }

    const sectionProgressRecords = await this.dataSource
      .getRepository(SectionProgress)
      .find({
        where: {
          progressId: progress.id,
        },
      });

    const sectionProgressMap = new Map(
      sectionProgressRecords.map((record) => [
        record.moduleSectionId,
        record,
      ]),
    );

    const incompleteSection = sections.find((section) => {
      const sectionProgress = sectionProgressMap.get(section.id);

      return (
        !sectionProgress ||
        sectionProgress.status !==
          SectionProgressStatus.COMPLETED
      );
    });

    if (incompleteSection) {
      throw new ForbiddenException(
        'Complete all module sections before attempting the final examination.',
      );
    }
  }

  /**
   * Record completion of a section's written content.
   *
   * No published quiz: section completes automatically.
   * Published quiz exists: mentee must pass it.
   */
  async completeSectionContent(
    menteeId: string,
    progressId: string,
    moduleSectionId: string,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const progressRepository = manager.getRepository(Progress);
      const sectionRepository = manager.getRepository(ModuleSection);
      const sectionProgressRepository =
        manager.getRepository(SectionProgress);

      const progress = await progressRepository.findOne({
        where: { id: progressId, menteeId },
      });

      if (!progress) {
        throw new NotFoundException(
          'Mentee progress record not found.',
        );
      }

      await this.assertSectionUnlocked(
        menteeId,
        progressId,
        moduleSectionId,
        manager,
      );

      const section = await sectionRepository.findOne({
        where: {
          id: moduleSectionId,
          isActive: true,
        },
      });

      if (!section) {
        throw new NotFoundException(
          'Active module section not found.',
        );
      }

      const hasTeachingContent =
        Array.isArray(section.content?.blocks) &&
        section.content.blocks.length > 0;

      if (!hasTeachingContent) {
        throw new BadRequestException(
          'This section does not have teaching content configured.',
        );
      }

      const sectionProgress =
        await sectionProgressRepository.findOne({
          where: { progressId, moduleSectionId },
        });

      if (!sectionProgress) {
        throw new NotFoundException(
          'Section progress record not found.',
        );
      }

      // Preserve the original completion timestamp on retries.
      if (!sectionProgress.contentCompletedAt) {
        sectionProgress.contentCompletedAt = new Date();
      }

      if (!sectionProgress.startedAt) {
        sectionProgress.startedAt =
          sectionProgress.contentCompletedAt;
      }

      await sectionProgressRepository.save(sectionProgress);

      const updatedSectionProgress =
        await this.evaluateSectionCompletion(
          manager,
          progress,
          sectionProgress,
        );

      const updatedProgress =
        await this.recalculateOverallProgress(
          manager,
          progress,
        );

      return {
        message: 'Section content completion recorded.',
        sectionProgress: updatedSectionProgress,
        overallProgress: updatedProgress,
      };
    });
  }

  /**
   * Update a mentee's learning-material progress.
   *
   * VIDEO:
   * Automatically completes at 90% watched.
   *
   * EBOOK / SLIDES:
   * Mentee explicitly marks the material complete.
   *
   * Module-level materials do not determine section completion.
   */
  async updateMaterialProgress(
    menteeId: string,
    progressId: string,
    learningMaterialId: string,
    lastPositionSeconds?: number,
    isCompleted?: boolean,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const progressRepository = manager.getRepository(Progress);
      const materialRepository =
        manager.getRepository(LearningMaterial);
      const materialProgressRepository =
        manager.getRepository(LearningMaterialProgress);
      const assignmentRepository =
        manager.getRepository(CohortModuleAssignment);
      const membershipRepository =
        manager.getRepository(CohortMentee);

      const progress = await progressRepository.findOne({
        where: { id: progressId, menteeId },
      });

      if (!progress) {
        throw new NotFoundException(
          'Mentee progress record not found.',
        );
      }

      const assignment = await assignmentRepository.findOne({
        where: { id: progress.assignmentId },
      });

      if (!assignment) {
        throw new NotFoundException(
          'Cohort module assignment not found.',
        );
      }

      const membership = await membershipRepository.findOne({
        where: {
          cohortId: assignment.cohortId,
          menteeId,
          status: CohortMembershipStatus.ACTIVE,
        },
      });

      if (!membership) {
        throw new ForbiddenException(
          'You are not an active member of this cohort.',
        );
      }

      const material = await materialRepository.findOne({
        where: {
          id: learningMaterialId,
          isActive: true,
        },
      });

      if (!material) {
        throw new NotFoundException(
          'Active learning material not found.',
        );
      }

      if (
        material.trainingModuleId !==
        assignment.trainingModuleId
      ) {
        throw new BadRequestException(
          'Learning material does not belong to the assigned training module.',
        );
      }

      const materialProgress =
        await materialProgressRepository.findOne({
          where: {
            progressId: progress.id,
            learningMaterialId: material.id,
          },
        });

      if (!materialProgress) {
        throw new NotFoundException(
          'Learning material progress record not found.',
        );
      }

      const previousMaterialStatus = materialProgress.status;

      if (
        lastPositionSeconds !== undefined &&
        (!Number.isFinite(lastPositionSeconds) ||
          lastPositionSeconds < 0)
      ) {
        throw new BadRequestException(
          'Last position must be a valid non-negative number.',
        );
      }

      if (!progress.startedAt) {
        progress.startedAt = new Date();
      }

      if (
        materialProgress.status ===
        LearningMaterialProgressStatus.NOT_STARTED
      ) {
        materialProgress.startedAt = new Date();
      }

      if (material.type === LearningMaterialType.VIDEO) {
        if (
          !material.durationSeconds ||
          material.durationSeconds <= 0
        ) {
          throw new BadRequestException(
            'Video duration must be configured before tracking progress.',
          );
        }

        if (lastPositionSeconds === undefined) {
          throw new BadRequestException(
            'Video playback position is required.',
          );
        }

        const position = Math.min(
          lastPositionSeconds,
          material.durationSeconds,
        );

        const watchedPercentage = Math.min(
          100,
          (position / material.durationSeconds) * 100,
        );

        materialProgress.durationSeconds =
          material.durationSeconds;

        materialProgress.lastPositionSeconds = Math.max(
          Number(materialProgress.lastPositionSeconds),
          position,
        );

        materialProgress.watchedPercentage = Math.max(
          Number(materialProgress.watchedPercentage),
          watchedPercentage,
        );

        if (
          Number(materialProgress.watchedPercentage) >= 90
        ) {
          materialProgress.status =
            LearningMaterialProgressStatus.COMPLETED;

          materialProgress.completedAt =
            materialProgress.completedAt ?? new Date();
        } else if (
          materialProgress.status !==
          LearningMaterialProgressStatus.COMPLETED
        ) {
          materialProgress.status =
            LearningMaterialProgressStatus.IN_PROGRESS;
        }
      } else {
        materialProgress.watchedPercentage = 0;
        materialProgress.lastPositionSeconds = 0;
        materialProgress.durationSeconds = null;

        if (isCompleted === true) {
          materialProgress.status =
            LearningMaterialProgressStatus.COMPLETED;

          materialProgress.completedAt =
            materialProgress.completedAt ?? new Date();
        } else if (
          materialProgress.status !==
          LearningMaterialProgressStatus.COMPLETED
        ) {
          materialProgress.status =
            LearningMaterialProgressStatus.IN_PROGRESS;
        }
      }

      await materialProgressRepository.save(materialProgress);

      if (
        previousMaterialStatus ===
        LearningMaterialProgressStatus.NOT_STARTED
      ) {
        await this.audit.record(
          {
            module: AuditModule.EMONC,
            action: AuditAction.STARTED,
            actorUserId: menteeId,
            entityType: 'LEARNING_MATERIAL_PROGRESS',
            entityId: materialProgress.id,
            description: 'Mentee started a learning material.',
            afterValues: {
              status: materialProgress.status,
            },
            metadata: {
              progressId: progress.id,
              learningMaterialId: material.id,
              materialType: material.type,
            },
          },
          manager,
        );
      }

      if (
        previousMaterialStatus !==
          LearningMaterialProgressStatus.COMPLETED &&
        materialProgress.status ===
          LearningMaterialProgressStatus.COMPLETED
      ) {
        await this.audit.record(
          {
            module: AuditModule.EMONC,
            action: AuditAction.COMPLETED,
            actorUserId: menteeId,
            entityType: 'LEARNING_MATERIAL_PROGRESS',
            entityId: materialProgress.id,
            description: 'Mentee completed a learning material.',
            beforeValues: {
              status: previousMaterialStatus,
            },
            afterValues: {
              status: materialProgress.status,
            },
            metadata: {
              progressId: progress.id,
              learningMaterialId: material.id,
              materialType: material.type,
            },
          },
          manager,
        );
      }

      await this.recalculateOverallProgress(manager, progress);

      return {
        message: 'Learning material progress updated.',
        materialProgress,
        sectionProgress: await manager
          .getRepository(SectionProgress)
          .find({
            where: { progressId: progress.id },
          }),
        overallProgress: await progressRepository.findOne({
          where: { id: progress.id },
        }),
      };
    });
  }

  /**
   * Evaluate section completion.
   *
   * Requirements:
   * - Section must have teaching content.
   * - Written content must be completed.
   * - A published section quiz must be passed if configured.
   *
   * Module-level materials and the general module video
   * do not block section completion.
   */
  private async evaluateSectionCompletion(
    manager: EntityManager,
    progress: Progress,
    sectionProgress: SectionProgress,
  ) {
    const sectionRepository = manager.getRepository(ModuleSection);
    const assessmentRepository =
      manager.getRepository(ModuleAssessment);
    const attemptRepository =
      manager.getRepository(AssessmentAttempt);

    const section = await sectionRepository.findOne({
      where: {
        id: sectionProgress.moduleSectionId,
        isActive: true,
      },
    });

    if (!section) {
      return sectionProgress;
    }

    const hasTeachingContent =
      Array.isArray(section.content?.blocks) &&
      section.content.blocks.length > 0;

    const sectionQuiz = await assessmentRepository.findOne({
      where: {
        moduleSectionId: section.id,
        trainingModuleId: section.trainingModuleId,
        type: AssessmentType.SECTION_QUIZ,
        isPublished: true,
      },
    });

    let quizPassed = true;

    if (sectionQuiz) {
      const passedAttempt = await attemptRepository.findOne({
        where: {
          assessmentId: sectionQuiz.id,
          menteeId: progress.menteeId,
          progressId: progress.id,
          status: AttemptStatus.PASSED,
        },
      });

      quizPassed = !!passedAttempt;
    }

    const previousSectionStatus = sectionProgress.status;

    const isComplete =
      hasTeachingContent &&
      !!sectionProgress.contentCompletedAt &&
      quizPassed;

    if (isComplete) {
      sectionProgress.status =
        SectionProgressStatus.COMPLETED;

      sectionProgress.completedAt =
        sectionProgress.completedAt ?? new Date();
    } else {
      // Preserve existing activity status when content has not
      // yet been marked complete.
      sectionProgress.status =
        sectionProgress.contentCompletedAt
          ? SectionProgressStatus.IN_PROGRESS
          : sectionProgress.startedAt
            ? SectionProgressStatus.IN_PROGRESS
            : SectionProgressStatus.NOT_STARTED;

      sectionProgress.completedAt = null;
    }

    if (
      sectionProgress.contentCompletedAt &&
      !sectionProgress.startedAt
    ) {
      sectionProgress.startedAt =
        sectionProgress.contentCompletedAt;
    }

    const savedSectionProgress = await manager
      .getRepository(SectionProgress)
      .save(sectionProgress);

    if (
      previousSectionStatus !==
        SectionProgressStatus.COMPLETED &&
      savedSectionProgress.status ===
        SectionProgressStatus.COMPLETED
    ) {
      await this.audit.record(
        {
          module: AuditModule.EMONC,
          action: AuditAction.COMPLETED,
          actorUserId: progress.menteeId,
          entityType: 'SECTION_PROGRESS',
          entityId: savedSectionProgress.id,
          description: 'Mentee completed a training module section.',
          beforeValues: {
            status: previousSectionStatus,
          },
          afterValues: {
            status: savedSectionProgress.status,
          },
          metadata: {
            progressId: progress.id,
            moduleSectionId:
              savedSectionProgress.moduleSectionId,
          },
        },
        manager,
      );
    }

    return savedSectionProgress;
  }

  /**
   * Recalculate overall module progress.
   *
   * Percentage is based on completed active sections.
   * Module completion requires all active sections and
   * a passed published final exam.
   */
  private async recalculateOverallProgress(
    manager: EntityManager,
    progress: Progress,
  ) {
    const assignmentRepository =
      manager.getRepository(CohortModuleAssignment);
    const sectionRepository =
      manager.getRepository(ModuleSection);
    const sectionProgressRepository =
      manager.getRepository(SectionProgress);
    const assessmentRepository =
      manager.getRepository(ModuleAssessment);
    const attemptRepository =
      manager.getRepository(AssessmentAttempt);
    const progressRepository = manager.getRepository(Progress);

    const previousProgressStatus = progress.status;
    const previousProgressPercentage = Number(
      progress.progressPercentage,
    );

    const assignment = await assignmentRepository.findOne({
      where: { id: progress.assignmentId },
    });

    if (!assignment) {
      throw new NotFoundException(
        'Cohort module assignment not found.',
      );
    }

    const activeSections = await sectionRepository.find({
      where: {
        trainingModuleId: assignment.trainingModuleId,
        isActive: true,
      },
    });

    const sectionProgressRecords =
      await sectionProgressRepository.find({
        where: { progressId: progress.id },
      });

    const sectionProgressMap = new Map<
      string,
      SectionProgress
    >(
      sectionProgressRecords.map((record) => [
        record.moduleSectionId,
        record,
      ]),
    );

    for (const section of activeSections) {
      let sectionProgress = sectionProgressMap.get(section.id);

      if (!sectionProgress) {
        sectionProgress = await sectionProgressRepository.save(
          sectionProgressRepository.create({
            progressId: progress.id,
            moduleSectionId: section.id,
            status: SectionProgressStatus.NOT_STARTED,
            startedAt: null,
            contentCompletedAt: null,
            completedAt: null,
          }),
        );
      }

      await this.evaluateSectionCompletion(
        manager,
        progress,
        sectionProgress,
      );
    }

    const refreshedSectionProgress =
      await sectionProgressRepository.find({
        where: { progressId: progress.id },
      });

    const completedSectionIds = new Set(
      refreshedSectionProgress
        .filter(
          (record) =>
            record.status === SectionProgressStatus.COMPLETED,
        )
        .map((record) => record.moduleSectionId),
    );

    const completedSections = activeSections.filter((section) =>
      completedSectionIds.has(section.id),
    ).length;

    progress.progressPercentage =
      activeSections.length > 0
        ? Math.round(
            (completedSections / activeSections.length) * 100,
          )
        : 0;

    const finalExam = await assessmentRepository.findOne({
      where: {
        trainingModuleId: assignment.trainingModuleId,
        type: AssessmentType.FINAL_EXAM,
        isPublished: true,
      },
    });

    let finalExamPassed = false;

    if (finalExam) {
      const passedAttempt = await attemptRepository.findOne({
        where: {
          assessmentId: finalExam.id,
          menteeId: progress.menteeId,
          progressId: progress.id,
          status: AttemptStatus.PASSED,
        },
      });

      finalExamPassed = !!passedAttempt;
    }

    const allSectionsCompleted =
      activeSections.length > 0 &&
      completedSections === activeSections.length;

    if (allSectionsCompleted && finalExamPassed) {
      progress.status = ProgressStatus.COMPLETED;

      progress.completedAt =
        progress.completedAt ?? new Date();
    } else {
      progress.completedAt = null;

      progress.status =
        progress.startedAt || completedSections > 0
          ? ProgressStatus.IN_PROGRESS
          : ProgressStatus.NOT_STARTED;
    }

    const savedProgress =
      await progressRepository.save(progress);

    if (
      previousProgressStatus !== ProgressStatus.COMPLETED &&
      savedProgress.status === ProgressStatus.COMPLETED
    ) {
      await this.audit.record(
        {
          module: AuditModule.EMONC,
          action: AuditAction.COMPLETED,
          actorUserId: savedProgress.menteeId,
          entityType: 'TRAINING_MODULE_PROGRESS',
          entityId: savedProgress.id,
          description: 'Mentee completed a training module.',
          beforeValues: {
            status: previousProgressStatus,
            progressPercentage: previousProgressPercentage,
          },
          afterValues: {
            status: savedProgress.status,
            progressPercentage: savedProgress.progressPercentage,
          },
          metadata: {
            assignmentId: savedProgress.assignmentId,
          },
        },
        manager,
      );
    }

    return savedProgress;
  }

  /**
   * Called by AssessmentsService after a mentee passes
   * a section quiz or final exam.
   */
  async handleAssessmentPassed(
    manager: EntityManager,
    assessmentId: string,
    progressId: string,
  ) {
    const assessmentRepository =
      manager.getRepository(ModuleAssessment);
    const attemptRepository =
      manager.getRepository(AssessmentAttempt);
    const progressRepository =
      manager.getRepository(Progress);
    const assignmentRepository =
      manager.getRepository(CohortModuleAssignment);
    const sectionProgressRepository =
      manager.getRepository(SectionProgress);

    const assessment = await assessmentRepository.findOne({
      where: {
        id: assessmentId,
        isPublished: true,
      },
    });

    if (!assessment) {
      throw new NotFoundException(
        'Published assessment not found.',
      );
    }

    const progress = await progressRepository.findOne({
      where: { id: progressId },
    });

    if (!progress) {
      throw new NotFoundException(
        'Mentee progress record not found.',
      );
    }

    const assignment = await assignmentRepository.findOne({
      where: { id: progress.assignmentId },
    });

    if (!assignment) {
      throw new NotFoundException(
        'Cohort module assignment not found.',
      );
    }

    if (
      assignment.trainingModuleId !==
      assessment.trainingModuleId
    ) {
      throw new BadRequestException(
        'Assessment does not belong to the assigned training module.',
      );
    }

    const passedAttempt = await attemptRepository.findOne({
      where: {
        assessmentId: assessment.id,
        progressId: progress.id,
        menteeId: progress.menteeId,
        status: AttemptStatus.PASSED,
      },
    });

    if (!passedAttempt) {
      throw new BadRequestException(
        'A passed assessment attempt is required to update progress.',
      );
    }

    if (assessment.type === AssessmentType.SECTION_QUIZ) {
      if (!assessment.moduleSectionId) {
        throw new BadRequestException(
          'Section quiz is not associated with a module section.',
        );
      }

      const sectionProgress =
        await sectionProgressRepository.findOne({
          where: {
            progressId: progress.id,
            moduleSectionId: assessment.moduleSectionId,
          },
        });

      if (!sectionProgress) {
        throw new NotFoundException(
          'Section progress record not found.',
        );
      }

      await this.evaluateSectionCompletion(
        manager,
        progress,
        sectionProgress,
      );
    } else if (
      assessment.type !== AssessmentType.FINAL_EXAM
    ) {
      throw new BadRequestException(
        'Unsupported assessment type for progress integration.',
      );
    }

    await this.recalculateOverallProgress(manager, progress);

    return progressRepository.findOne({
      where: { id: progress.id },
    });
  }

  /**
   * Mentee: retrieve the authenticated mentee's overall progress.
   */
  async findMenteeProgress(menteeId: string) {
    return this.progressRepository.find({
      where: { menteeId },
      relations: { assignment: true },
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * Mentor: retrieve overall progress for mentees in the mentor's cohorts.
   */
  async findMentorProgress(mentorId: string) {
    return this.progressRepository
      .createQueryBuilder('progress')
      .innerJoinAndSelect('progress.mentee', 'mentee')
      .innerJoinAndSelect('progress.assignment', 'assignment')
      .innerJoinAndSelect('assignment.cohort', 'cohort')
      .where('cohort.mentorId = :mentorId', { mentorId })
      .andWhere('mentee.status = :accountStatus', {
        accountStatus: AccountStatus.ACTIVE,
      })
      .andWhere('mentee.deletedAt IS NULL')
      .orderBy('progress.createdAt', 'DESC')
      .getMany();
  }

  /**
   * County Mentor/RH: retrieve overall mentee progress
   * within the assigned county.
   */
  async findCountyProgress(countyMentorId: string) {
    const organizationAssignmentRepository =
      this.dataSource.getRepository(UserOrganizationAssignment);

    const countyAssignments =
      await organizationAssignmentRepository.find({
        where: {
          userId: countyMentorId,
          level: OrganizationLevel.COUNTY,
          endDate: IsNull(),
        },
      });

    const countyIds = [
      ...new Set(
        countyAssignments
          .map((assignment) => assignment.countyId)
          .filter((countyId): countyId is string => !!countyId),
      ),
    ];

    if (countyIds.length === 0) {
      return {
        totalMentors: 0,
        totalMentees: 0,
        mentorSummaries: [],
        menteeProgress: [],
      };
    }

    const progressRecords = await this.progressRepository
      .createQueryBuilder('progress')
      .innerJoinAndSelect('progress.mentee', 'mentee')
      .innerJoinAndSelect('progress.assignment', 'assignment')
      .innerJoinAndSelect('assignment.cohort', 'cohort')
      .innerJoinAndSelect('cohort.mentor', 'mentor')
      .innerJoin('cohort.facility', 'facility')
      .innerJoin('facility.subCounty', 'subCounty')
      .innerJoin('subCounty.county', 'county')
      .where('county.id IN (:...countyIds)', { countyIds })
      .andWhere('mentee.status = :accountStatus', {
        accountStatus: AccountStatus.ACTIVE,
      })
      .andWhere('mentee.deletedAt IS NULL')
      .orderBy('progress.createdAt', 'DESC')
      .getMany();

    const mentorMap = new Map<
      string,
      {
        mentorId: string;
        mentorName: string;
        cohortIds: Set<string>;
        menteeIds: Set<string>;
        totalProgress: number;
        progressCount: number;
      }
    >();

    for (const record of progressRecords) {
      const mentor = record.assignment.cohort.mentor;
      const cohortId = record.assignment.cohort.id;

      let summary = mentorMap.get(mentor.id);

      if (!summary) {
        summary = {
          mentorId: mentor.id,
          mentorName: `${mentor.firstName} ${mentor.lastName}`,
          cohortIds: new Set<string>(),
          menteeIds: new Set<string>(),
          totalProgress: 0,
          progressCount: 0,
        };

        mentorMap.set(mentor.id, summary);
      }

      summary.cohortIds.add(cohortId);
      summary.menteeIds.add(record.menteeId);
      summary.totalProgress += Number(record.progressPercentage);
      summary.progressCount += 1;
    }

    const mentorSummaries = Array.from(mentorMap.values()).map(
      (summary) => ({
        mentorId: summary.mentorId,
        mentorName: summary.mentorName,
        totalCohorts: summary.cohortIds.size,
        totalMentees: summary.menteeIds.size,
        averageProgress:
          summary.progressCount > 0
            ? Number(
                (
                  summary.totalProgress / summary.progressCount
                ).toFixed(2),
              )
            : 0,
      }),
    );

    const menteeProgress = progressRecords.map((record) => ({
      progressId: record.id,
      menteeId: record.menteeId,
      menteeName: `${record.mentee.firstName} ${record.mentee.lastName}`,
      mentorId: record.assignment.cohort.mentor.id,
      mentorName: `${record.assignment.cohort.mentor.firstName} ${record.assignment.cohort.mentor.lastName}`,
      cohortId: record.assignment.cohort.id,
      assignmentId: record.assignmentId,
      progressPercentage: Number(record.progressPercentage),
      status: record.status,
      startedAt: record.startedAt,
      completedAt: record.completedAt,
    }));

    return {
      totalMentors: mentorSummaries.length,
      totalMentees: new Set(
        progressRecords.map((record) => record.menteeId),
      ).size,
      mentorSummaries,
      menteeProgress,
    };
  }

  /**
   * Retrieve one mentee's overall progress
   * for a specific cohort-module assignment.
   */
  async findByMenteeAndAssignment(
    menteeId: string,
    assignmentId: string,
  ) {
    const progress = await this.progressRepository.findOne({
      where: { menteeId, assignmentId },
      relations: {
        mentee: true,
        assignment: true,
      },
    });

    if (!progress) {
      throw new NotFoundException(
        'Progress record not found.',
      );
    }

    return progress;
  }
}