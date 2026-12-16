
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';

import {
  In,
  Repository,
  SelectQueryBuilder,
  Brackets,
  DataSource,
} from 'typeorm';

import { User } from '../../shared/users/entities/user.entity.js';
import { AccountStatus } from '../../shared/users/enum/users.enum.js';

import { OrganizationLevel } from '../../shared/user-organization-assignments/enum/organization-level.enum.js';
import { UserOrganizationAssignment } from '../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';

import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { Role } from '../../shared/rbac/roles/entities/role.entity.js';
import { SystemModule } from '../../shared/rbac/enum/system-module.enum.js';

import { Facility } from '../../facilities/entities/facility.entity.js';

import { CreateMenteeDto } from './dto/create-mentee.dto.js';

import { UsersService } from '../../shared/users/users.service.js';
import { InvitationsService } from '../../shared/invitations/invitations.service.js';

import { AuditService } from '../../shared/audit/audit.service.js';
import { AuditAction } from '../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../shared/audit/enums/audit-module.enum.js';

import { CohortMentee } from '../cohorts/entities/cohort-mentee.entity.js';
import { CohortModuleAssignment } from '../cohorts/cohort-module-assignments/entities/cohort-module-assignment.entity.js';
import { TrainingSession } from '../cohorts/cohort-module-assignments/training-sessions/entities/training-sessions.entity.js';

import {
  CohortMembershipStatus,
  CohortStatus,
} from '../cohorts/enum/cohorts.enum.js';

import { TrainingSessionStatus } from '../cohorts/cohort-module-assignments/training-sessions/enums/training-session-status.enum.js';

import { TrainingModuleStatus } from '../modules/training-modules/enum/training-module-status.enum.js';

import { Progress } from '../progress/entities/progress.entity.js';
import { SectionProgress } from '../progress/entities/section-progress.entity.js';
import { LearningMaterialProgress } from '../progress/entities/learning-material-progress.entity.js';
import { LearningMaterialProgressStatus } from '../progress/enums/learning-progress-status.enum.js';

import { ModuleSection } from '../modules/module-sections/entities/module-section.entity.js';
import { LearningMaterial } from '../modules/learning-materials/entities/learning-material.entity.js';

import { ModuleAssessment } from '../modules/assessments/entities/module-assessment.entity.js';
import { AssessmentAttempt } from '../modules/assessments/entities/assessment-attempt.entity.js';
import { AssessmentType } from '../modules/assessments/enums/assessment-type.enum.js';
import { AttemptStatus } from '../modules/assessments/enums/attempt-status.enum.js';

import { ProgressStatus } from '../progress/enums/progress-status.enum.js';
import { SectionProgressStatus } from '../progress/enums/section-progress-status.enum.js';
import { ProgressService } from '../progress/progress.service.js';

@Injectable()
export class MenteesService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(Facility)
    private readonly facilityRepository: Repository<Facility>,

    @InjectRepository(CohortMentee)
    private readonly cohortMenteeRepository: Repository<CohortMentee>,

    @InjectRepository(CohortModuleAssignment)
    private readonly cohortModuleAssignmentRepository: Repository<CohortModuleAssignment>,

    @InjectRepository(Progress)
    private readonly progressRepository: Repository<Progress>,

    @InjectRepository(SectionProgress)
    private readonly sectionProgressRepository: Repository<SectionProgress>,

    @InjectRepository(TrainingSession)
    private readonly trainingSessionRepository: Repository<TrainingSession>,

    private readonly usersService: UsersService,

    private readonly invitationsService: InvitationsService,

    private readonly dataSource: DataSource,

    private readonly progressService: ProgressService,

    private readonly audit: AuditService,
  ) {}

  /**
   * Create a mentee account.
   *
   * Workflow:
   * 1. Validate the County Mentor RH actor.
   * 2. Validate the selected facility belongs to the actor's county.
   * 3. Create the pending Mentee account.
   * 4. Create the facility organization assignment.
   * 5. Assign the EMONC MENTEE role.
   * 6. Send the shared invitation after transaction commits.
   *
   * Cohort membership is handled separately by Mentors.
   */
  async create(
    dto: CreateMenteeDto,
    createdBy: string,
    actorOrganizationAssignmentId: string,
  ) {
    if (!actorOrganizationAssignmentId) {
      throw new ForbiddenException(
        'An organization assignment ID is required',
      );
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const now = new Date();

      // 1. Validate the County Mentor RH actor and county assignment.
      const actorRoleAssignment = await manager
        .getRepository(UserRoleAssignment)
        .createQueryBuilder('roleAssignment')
        .innerJoinAndSelect('roleAssignment.role', 'role')
        .innerJoin('roleAssignment.user', 'actorUser')
        .innerJoinAndSelect(
          'roleAssignment.organizationAssignment',
          'organizationAssignment',
        )
        .where('roleAssignment.userId = :createdBy', { createdBy })
        .andWhere('actorUser.status = :status', {
          status: AccountStatus.ACTIVE,
        })
        .andWhere('role.code = :roleCode', {
          roleCode: 'COUNTY_MENTOR_RH',
        })
        .andWhere('role.module = :module', {
          module: SystemModule.EMONC,
        })
        .andWhere('role.isActive = :isActive', {
          isActive: true,
        })
        .andWhere(
          'roleAssignment.organizationAssignmentId = :assignmentId',
          { assignmentId: actorOrganizationAssignmentId },
        )
        .andWhere('roleAssignment.revokedAt IS NULL')
        .andWhere(
          '(roleAssignment.expiresAt IS NULL OR roleAssignment.expiresAt > :now)',
          { now },
        )
        .andWhere('organizationAssignment.userId = :createdBy', {
          createdBy,
        })
        .andWhere('organizationAssignment.level = :level', {
          level: OrganizationLevel.COUNTY,
        })
        .andWhere('organizationAssignment.endDate IS NULL')
        .andWhere('organizationAssignment.startDate <= :now', {
          now,
        })
        .getOne();

      const actorCountyId =
        actorRoleAssignment?.organizationAssignment?.countyId;

      if (!actorCountyId) {
        throw new ForbiddenException(
          'An active County Mentor RH county assignment is required',
        );
      }

      // 2. Validate the selected facility.
      const facility = await manager.getRepository(Facility).findOne({
        where: {
          id: dto.facilityId,
          isActive: true,
        },
        relations: {
          subCounty: true,
        },
      });

      if (!facility || !facility.subCounty) {
        throw new NotFoundException(
          'Active facility or its sub-county not found',
        );
      }

      if (facility.subCounty.countyId !== actorCountyId) {
        throw new ForbiddenException(
          'You may assign mentees only to facilities within your assigned county',
        );
      }

      // 3. Find the active EMONC MENTEE role.
      const menteeRole = await manager.getRepository(Role).findOne({
        where: {
          code: 'MENTEE',
          module: SystemModule.EMONC,
          isActive: true,
        },
      });

      if (!menteeRole) {
        throw new NotFoundException(
          'Active EMONC MENTEE role not found',
        );
      }

      // 4. Create the pending Mentee account inside the transaction.
      const mentee = await this.usersService.create(
        {
          firstName: dto.firstName,
          lastName: dto.lastName,
          email: dto.email,
          phoneNumber: dto.phoneNumber,
          cadreId: dto.cadreId,
        },
        createdBy,
        manager,
      );

      // 5. Create the facility organization assignment.
      const organizationAssignment = manager
        .getRepository(UserOrganizationAssignment)
        .create({
          userId: mentee.id,
          level: OrganizationLevel.FACILITY,
          facilityId: facility.id,
          countyId: null,
          subCountyId: null,
          communityUnitId: null,
          startDate: now,
          endDate: null,
          assignedBy: createdBy,
        });

      const savedOrganizationAssignment = await manager
        .getRepository(UserOrganizationAssignment)
        .save(organizationAssignment);

      // 6. Assign the MENTEE role at facility scope.
      const roleAssignment = manager
        .getRepository(UserRoleAssignment)
        .create({
          userId: mentee.id,
          roleId: menteeRole.id,
          organizationAssignmentId: savedOrganizationAssignment.id,
          assignedBy: createdBy,
          assignedAt: now,
          expiresAt: null,
          revokedAt: null,
          revokedBy: null,
        });

      await manager
        .getRepository(UserRoleAssignment)
        .save(roleAssignment);

      await this.audit.record(
        {
          module: AuditModule.EMONC,
          action: AuditAction.CREATED,
          actorUserId: createdBy,
          entityType: 'MENTEE',
          entityId: mentee.id,
          description: 'EMONC mentee account created',
          afterValues: {
            facilityId: facility.id,
            roleId: menteeRole.id,
          },
        },
        manager,
      );

      return {
        mentee,
        organizationAssignment: savedOrganizationAssignment,
      };
    });

    // 7. Send the shared invitation only after the transaction commits.
    await this.invitationsService.issueInvitation(
      result.mentee.id,
      createdBy,
    );

    return {
      message: 'Mentee created and invitation sent successfully',
      mentee: result.mentee,
      organizationAssignment: result.organizationAssignment,
    };
  }

  /**
   * Base query for identifying legitimate EMONC mentees.
   */
  private createMenteeQuery(): SelectQueryBuilder<User> {
    const now = new Date();

    return this.userRepository
      .createQueryBuilder('user')
      .select([
        'user.id',
        'user.firstName',
        'user.lastName',
        'user.email',
        'user.phoneNumber',
        'user.status',
        'user.cadreId',
        'user.createdAt',
      ])
      .innerJoinAndSelect(
        'user.organizationAssignments',
        'organizationAssignment',
        `
          organizationAssignment.level = :level
          AND organizationAssignment.endDate IS NULL
          AND organizationAssignment.startDate <= :now
        `,
        {
          level: OrganizationLevel.FACILITY,
          now,
        },
      )
      .innerJoin(
        UserRoleAssignment,
        'roleAssignment',
        `
          roleAssignment.userId = user.id
          AND roleAssignment.organizationAssignmentId = organizationAssignment.id
        `,
      )
      .innerJoin(
        Role,
        'role',
        'role.id = roleAssignment.roleId',
      )
      .where('role.code = :roleCode', {
        roleCode: 'MENTEE',
      })
      .andWhere('role.module = :module', {
        module: SystemModule.EMONC,
      })
      .andWhere('role.isActive = :roleActive', {
        roleActive: true,
      })
      .andWhere('roleAssignment.revokedAt IS NULL')
      .andWhere(
        '(roleAssignment.expiresAt IS NULL OR roleAssignment.expiresAt > :now)',
        { now },
      )
      .andWhere('roleAssignment.assignedAt <= :now')
      .andWhere('user.deletedAt IS NULL')
      .distinct(true);
  }

  /**
   * Get all mentees with filtering and pagination.
   */
  async findAll(query: {
    search?: string;
    status?: AccountStatus;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(query.page) || 1);

    const limit = Math.min(
      100,
      Math.max(1, Number(query.limit) || 20),
    );

    const queryBuilder = this.createMenteeQuery();

    if (query.status) {
      queryBuilder.andWhere('user.status = :status', {
        status: query.status,
      });
    }

    if (query.search?.trim()) {
      const search = `%${query.search.trim()}%`;

      queryBuilder.andWhere(
        new Brackets((qb) => {
          qb.where('user.firstName LIKE :search', { search })
            .orWhere('user.lastName LIKE :search', { search })
            .orWhere('user.email LIKE :search', { search })
            .orWhere('user.phoneNumber LIKE :search', { search });
        }),
      );
    }

    queryBuilder
      .orderBy('user.firstName', 'ASC')
      .addOrderBy('user.lastName', 'ASC')
      .skip((page - 1) * limit)
      .take(limit);

    const [mentees, total] =
      await queryBuilder.getManyAndCount();

    return {
      data: mentees,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get one mentee by ID.
   */
  async findOne(id: string) {
    const mentee = await this.createMenteeQuery()
      .andWhere('user.id = :id', { id })
      .getOne();

    if (!mentee) {
      throw new NotFoundException(
        `Mentee with ID ${id} not found`,
      );
    }

    return mentee;
  }

  /**
   * Get eligible active mentees.
   */
  async findEligible() {
    return this.createMenteeQuery()
      .andWhere('user.status = :status', {
        status: AccountStatus.ACTIVE,
      })
      .orderBy('user.firstName', 'ASC')
      .addOrderBy('user.lastName', 'ASC')
      .getMany();
  }

  /**
   * Get mentee statistics.
   */
  async getStatistics() {
    const results = await this.createMenteeQuery()
      .select('user.status', 'status')
      .addSelect('COUNT(DISTINCT user.id)', 'count')
      .groupBy('user.status')
      .getRawMany();

    const statistics = {
      total: 0,
      active: 0,
      inactive: 0,
      pending: 0,
      deactivated: 0,
    };

    for (const result of results) {
      const count = Number(result.count);

      statistics.total += count;

      switch (result.status) {
        case AccountStatus.ACTIVE:
          statistics.active = count;
          break;

        case AccountStatus.INACTIVE:
          statistics.inactive = count;
          break;

        case AccountStatus.PENDING:
          statistics.pending = count;
          break;

        case AccountStatus.DEACTIVATED:
          statistics.deactivated = count;
          break;
      }
    }

    return statistics;
  }

  /**
   * Get the logged-in mentee's assigned learning modules.
   *
   * Only published modules assigned to the mentee's active
   * cohort are returned.
   */
  async getMyLearning(userId: string) {
    const mentee = await this.createMenteeQuery()
      .andWhere('user.id = :userId', { userId })
      .andWhere('user.status = :status', {
        status: AccountStatus.ACTIVE,
      })
      .getOne();

    if (!mentee) {
      throw new NotFoundException('Active mentee account not found');
    }

    const membership = await this.cohortMenteeRepository.findOne({
      where: {
        menteeId: userId,
        status: CohortMembershipStatus.ACTIVE,
        cohort: { status: CohortStatus.ACTIVE },
      },
      relations: { cohort: true },
      order: { assignedAt: 'DESC' },
    });

    if (!membership?.cohort) {
      return {
        message: 'No active cohort membership found',
        cohort: null,
        totalModules: 0,
        modules: [],
      };
    }

    const cohort = membership.cohort;

    const assignments = await this.cohortModuleAssignmentRepository.find({
      where: {
        cohortId: cohort.id,
        trainingModule: {
          status: TrainingModuleStatus.PUBLISHED,
        },
      },
      relations: {
        trainingModule: {
          sections: true,
        },
      },
      order: {
        assignedAt: 'ASC',
      },
    });

    const assignmentIds = assignments.map(
      (assignment) => assignment.id,
    );

    const progressRecords = assignmentIds.length
      ? await this.progressRepository.find({
          where: {
            menteeId: userId,
            assignmentId: In(assignmentIds),
          },
        })
      : [];

    const progressByAssignment = new Map(
      progressRecords.map((progress) => [
        progress.assignmentId,
        progress,
      ]),
    );

    const progressIds = progressRecords.map(
      (progress) => progress.id,
    );

    const sectionProgressRecords = progressIds.length
      ? await this.sectionProgressRepository.find({
          where: {
            progressId: In(progressIds),
            moduleSection: {
              isActive: true,
            },
          },
          relations: {
            moduleSection: true,
          },
        })
      : [];

    const sectionProgressByProgress = new Map<
      string,
      SectionProgress[]
    >();

    for (const record of sectionProgressRecords) {
      const records =
        sectionProgressByProgress.get(record.progressId) ?? [];

      records.push(record);

      sectionProgressByProgress.set(
        record.progressId,
        records,
      );
    }

    const modules = assignments.map((assignment) => {
      const trainingModule = assignment.trainingModule;

      const activeSections = (trainingModule.sections ?? [])
        .filter((section) => section.isActive)
        .sort((a, b) => a.displayOrder - b.displayOrder);

      const progress = progressByAssignment.get(assignment.id);

      const sectionProgress = progress
        ? sectionProgressByProgress.get(progress.id) ?? []
        : [];

      const sectionProgressBySectionId = new Map(
        sectionProgress.map((record) => [
          record.moduleSectionId,
          record,
        ]),
      );

      let previousSectionsCompleted = true;

      const sections = activeSections.map((section, index) => {
        const savedProgress =
          sectionProgressBySectionId.get(section.id);

        const status =
          savedProgress?.status ??
          SectionProgressStatus.NOT_STARTED;

        const isUnlocked =
          index === 0 || previousSectionsCompleted;

        if (status !== SectionProgressStatus.COMPLETED) {
          previousSectionsCompleted = false;
        }

        return {
          id: section.id,
          title: section.title,
          description: section.description,
          displayOrder: section.displayOrder,
          status,
          isUnlocked,
          isLocked: !isUnlocked,
          startedAt: savedProgress?.startedAt ?? null,
          completedAt: savedProgress?.completedAt ?? null,
        };
      });

      return {
        assignmentId: assignment.id,
        assignedAt: assignment.assignedAt,
        id: trainingModule.id,
        title: trainingModule.title,
        description: trainingModule.description,
        learningObjectives: trainingModule.learningObjectives,
        estimatedDurationMinutes:
          trainingModule.estimatedDurationMinutes,
        publishedAt: trainingModule.publishedAt,
        status: progress?.status ?? ProgressStatus.NOT_STARTED,
        progressPercentage: progress?.progressPercentage ?? 0,
        totalSections: sections.length,
        completedSections: sections.filter(
          (section) =>
            section.status === SectionProgressStatus.COMPLETED,
        ).length,
        sections,
      };
    });

    return {
      message: 'Assigned learning modules retrieved successfully',
      cohort: {
        id: cohort.id,
        name: cohort.name,
        status: cohort.status,
      },
      totalModules: modules.length,
      modules,
    };
  }

  /**
   * Return learning materials only when the requested section is unlocked.
   *
   * Learning materials are module-level. Material progress is associated
   * with the module Progress record, not SectionProgress.
   */
  async getMySectionMaterials(userId: string, sectionId: string) {
    const mentee = await this.createMenteeQuery()
      .andWhere('user.id = :userId', { userId })
      .andWhere('user.status = :status', {
        status: AccountStatus.ACTIVE,
      })
      .getOne();

    if (!mentee) {
      throw new NotFoundException('Active mentee account not found');
    }

    const membership = await this.cohortMenteeRepository.findOne({
      where: {
        menteeId: userId,
        status: CohortMembershipStatus.ACTIVE,
        cohort: {
          status: CohortStatus.ACTIVE,
        },
      },
      relations: {
        cohort: true,
      },
      order: {
        assignedAt: 'DESC',
      },
    });

    if (!membership?.cohort) {
      throw new NotFoundException('No active cohort membership found');
    }

    const section = await this.dataSource
      .getRepository(ModuleSection)
      .findOne({
        where: {
          id: sectionId,
          isActive: true,
          trainingModule: {
            status: TrainingModuleStatus.PUBLISHED,
          },
        },
        relations: {
          trainingModule: true,
        },
      });

    if (!section) {
      throw new NotFoundException(
        'Published active module section not found',
      );
    }

    const assignment =
      await this.cohortModuleAssignmentRepository.findOne({
        where: {
          cohortId: membership.cohort.id,
          trainingModuleId: section.trainingModuleId,
        },
      });

    if (!assignment) {
      throw new ForbiddenException(
        'This training module is not assigned to your active cohort',
      );
    }

    const progress = await this.progressRepository.findOne({
      where: {
        menteeId: userId,
        assignmentId: assignment.id,
      },
    });

    if (!progress) {
      throw new NotFoundException(
        'Learning progress has not been initialized for this module assignment',
      );
    }

    await this.progressService.assertSectionUnlocked(
      userId,
      progress.id,
      sectionId,
    );

    const requestedSectionProgress =
      await this.sectionProgressRepository.findOne({
        where: {
          progressId: progress.id,
          moduleSectionId: sectionId,
        },
      });

    if (!requestedSectionProgress) {
      throw new NotFoundException(
        'Section progress has not been initialized for this module assignment',
      );
    }

    // Materials are retrieved by their training module.
    const materials = await this.dataSource
      .getRepository(LearningMaterial)
      .find({
        where: {
          trainingModuleId: section.trainingModuleId,
          isActive: true,
        },
        order: {
          displayOrder: 'ASC',
        },
      });

    // Material progress is retrieved by the module progress ID.
    const materialProgressRecords = await this.dataSource
      .getRepository(LearningMaterialProgress)
      .find({
        where: {
          progressId: progress.id,
        },
      });

    const materialProgressById = new Map(
      materialProgressRecords.map((record) => [
        record.learningMaterialId,
        record,
      ]),
    );

    return {
      section: {
        id: section.id,
        title: section.title,
        description: section.description,
        displayOrder: section.displayOrder,
        isUnlocked: true,
        status: requestedSectionProgress.status,
      },

      materials: materials.map((material) => {
        const materialProgress =
          materialProgressById.get(material.id);

        return {
          id: material.id,
          title: material.title,
          description: material.description,
          type: material.type,
          fileUrl: material.fileUrl,
          fileName: material.fileName,
          mimeType: material.mimeType,
          externalUrl: material.externalUrl,
          durationSeconds: material.durationSeconds,
          isRequired: material.isRequired,
          displayOrder: material.displayOrder,

          progress: {
            status:
              materialProgress?.status ??
              LearningMaterialProgressStatus.NOT_STARTED,
            watchedPercentage:
              materialProgress?.watchedPercentage ?? 0,
            durationSeconds:
              materialProgress?.durationSeconds ??
              material.durationSeconds ??
              0,
            lastPositionSeconds:
              materialProgress?.lastPositionSeconds ?? 0,
          },
        };
      }),
    };
  }

  /**
   * Get the logged-in mentee's personal dashboard.
   */
  async getMyDashboard(userId: string) {
    // 1. Validate the logged-in mentee.
    const mentee = await this.createMenteeQuery()
      .andWhere('user.id = :userId', { userId })
      .andWhere('user.status = :status', {
        status: AccountStatus.ACTIVE,
      })
      .getOne();

    if (!mentee) {
      throw new NotFoundException(
        'Active mentee account not found',
      );
    }

    const organizationAssignment =
      mentee.organizationAssignments?.[0];

    if (!organizationAssignment?.facilityId) {
      throw new NotFoundException(
        'Mentee facility assignment not found',
      );
    }

    // 2. Load the mentee's facility.
    const facility = await this.facilityRepository.findOne({
      where: {
        id: organizationAssignment.facilityId,
      },
    });

    // 3. Find the mentee's latest active membership in an active cohort.
    const membership = await this.cohortMenteeRepository.findOne({
      where: {
        menteeId: userId,
        status: CohortMembershipStatus.ACTIVE,
        cohort: {
          status: CohortStatus.ACTIVE,
        },
      },
      relations: {
        cohort: {
          facility: true,
          mentor: true,
        },
      },
      order: {
        assignedAt: 'DESC',
      },
    });

    if (!membership?.cohort) {
      return {
        message: 'Mentee dashboard retrieved successfully',

        profile: {
          id: mentee.id,
          firstName: mentee.firstName,
          lastName: mentee.lastName,
          fullName: `${mentee.firstName} ${mentee.lastName}`,
          email: mentee.email,
          phoneNumber: mentee.phoneNumber,
          cadreId: mentee.cadreId,
          facilityId: organizationAssignment.facilityId,
          facilityName: facility?.name ?? null,
          status: mentee.status,
          joinedAt: mentee.createdAt,
        },

        cohort: null,
        mentor: null,

        learningSummary: {
          totalModules: 0,
          completedModules: 0,
          inProgressModules: 0,
          notStartedModules: 0,
          totalSections: 0,
          completedSections: 0,
          remainingSections: 0,
          overallProgress: 0,
        },

        modules: [],
        upcomingSessions: [],

        assessments: {
          pending: [],
          completed: [],
          competency: {
            status: 'NOT_ASSESSED',
            totalAssessments: 0,
            completed: 0,
            pending: 0,
            latestAssessment: null,
          },
        },
      };
    }

    const cohort = membership.cohort;
    const mentor = cohort.mentor;

    // 4. Load published modules assigned to the mentee's cohort.
    const moduleAssignments =
      await this.cohortModuleAssignmentRepository.find({
        where: {
          cohortId: cohort.id,
          trainingModule: {
            status: TrainingModuleStatus.PUBLISHED,
          },
        },
        relations: {
          trainingModule: {
            sections: true,
          },
        },
        order: {
          assignedAt: 'ASC',
        },
      });

    const assignmentIds = moduleAssignments.map(
      (assignment) => assignment.id,
    );

    // 5. Load the mentee's progress for those module assignments.
    const progressRecords =
      assignmentIds.length > 0
        ? await this.progressRepository.find({
            where: {
              menteeId: userId,
              assignmentId: In(assignmentIds),
            },
          })
        : [];

    const progressByAssignment = new Map(
      progressRecords.map((progress) => [
        progress.assignmentId,
        progress,
      ]),
    );

    // 6. Load section progress for the mentee.
    const progressIds = progressRecords.map(
      (progress) => progress.id,
    );

    const sectionProgressRecords =
      progressIds.length > 0
        ? await this.sectionProgressRepository.find({
            where: {
              progressId: In(progressIds),
              moduleSection: {
                isActive: true,
              },
            },
            relations: {
              moduleSection: true,
            },
          })
        : [];

    const sectionProgressByProgress = new Map<
      string,
      SectionProgress[]
    >();

    for (const sectionProgress of sectionProgressRecords) {
      const existing =
        sectionProgressByProgress.get(
          sectionProgress.progressId,
        ) ?? [];

      existing.push(sectionProgress);

      sectionProgressByProgress.set(
        sectionProgress.progressId,
        existing,
      );
    }

    // Required materials belong to modules, not individual sections.
    const trainingModuleIds = moduleAssignments.map(
      (assignment) => assignment.trainingModuleId,
    );

    const requiredMaterials = trainingModuleIds.length
      ? await this.dataSource
          .getRepository(LearningMaterial)
          .find({
            where: {
              trainingModuleId: In(trainingModuleIds),
              isActive: true,
              isRequired: true,
            },
          })
      : [];

    // LearningMaterialProgress is associated with Progress through
    // progressId. It does not use sectionProgressId.
    const requiredMaterialProgress =
      progressIds.length > 0 && requiredMaterials.length > 0
        ? await this.dataSource
            .getRepository(LearningMaterialProgress)
            .find({
              where: {
                progressId: In(progressIds),
                learningMaterialId: In(
                  requiredMaterials.map(
                    (material) => material.id,
                  ),
                ),
              },
            })
        : [];

    const completedMaterialProgressKeys = new Set(
      requiredMaterialProgress
        .filter(
          (record) =>
            record.status ===
            LearningMaterialProgressStatus.COMPLETED,
        )
        .map(
          (record) =>
            `${record.progressId}:${record.learningMaterialId}`,
        ),
    );

    // Group required materials by training module.
    const requiredMaterialsByModule = new Map<
      string,
      LearningMaterial[]
    >();

    for (const material of requiredMaterials) {
      const existing =
        requiredMaterialsByModule.get(
          material.trainingModuleId,
        ) ?? [];

      existing.push(material);

      requiredMaterialsByModule.set(
        material.trainingModuleId,
        existing,
      );
    }

    // 7. Build the module dashboard and calculate learning totals.
    let totalSections = 0;
    let completedSections = 0;
    let completedModules = 0;
    let inProgressModules = 0;
    let notStartedModules = 0;

    const modules = moduleAssignments.map((assignment) => {
      const trainingModule = assignment.trainingModule;

      const activeSections = (trainingModule?.sections ?? [])
        .filter((section) => section.isActive)
        .sort(
          (a, b) => a.displayOrder - b.displayOrder,
        );

      const progress = progressByAssignment.get(
        assignment.id,
      );

      const sectionProgress = progress
        ? sectionProgressByProgress.get(progress.id) ?? []
        : [];

      const sectionProgressBySectionId = new Map(
        sectionProgress.map((item) => [
          item.moduleSectionId,
          item,
        ]),
      );

      // Required material completion is evaluated at module level.
      const requiredForModule =
        requiredMaterialsByModule.get(trainingModule.id) ?? [];

      const requiredMaterialsCompleted =
        requiredForModule.every(
          (material) =>
            !!progress &&
            completedMaterialProgressKeys.has(
              `${progress.id}:${material.id}`,
            ),
        );

      let previousSectionsCompleted = true;

      const sectionDetails = activeSections.map((section, index) => {
        const savedProgress =
          sectionProgressBySectionId.get(section.id);

        const status =
          savedProgress?.status ??
          SectionProgressStatus.NOT_STARTED;

        const isUnlocked =
          index === 0 || previousSectionsCompleted;

        if (status !== SectionProgressStatus.COMPLETED) {
          previousSectionsCompleted = false;
        }

        return {
          id: section.id,
          title: section.title,
          description: section.description,
          displayOrder: section.displayOrder,
          status,
          isUnlocked,
          isLocked: !isUnlocked,
          requiredMaterialsCompleted,
          startedAt: savedProgress?.startedAt ?? null,
          completedAt: savedProgress?.completedAt ?? null,
        };
      });

      const moduleTotalSections = activeSections.length;

      const moduleCompletedSections = sectionDetails.filter(
        (section) =>
          section.status === SectionProgressStatus.COMPLETED,
      ).length;

      const moduleRemainingSections =
        moduleTotalSections - moduleCompletedSections;

      const progressPercentage =
        moduleTotalSections > 0
          ? Math.round(
              (moduleCompletedSections / moduleTotalSections) *
                100,
            )
          : 0;

      const status =
        progress?.status ?? ProgressStatus.NOT_STARTED;

      totalSections += moduleTotalSections;
      completedSections += moduleCompletedSections;

      if (status === ProgressStatus.COMPLETED) {
        completedModules += 1;
      } else if (status === ProgressStatus.IN_PROGRESS) {
        inProgressModules += 1;
      } else {
        notStartedModules += 1;
      }

      return {
        assignmentId: assignment.id,
        assignedAt: assignment.assignedAt,

        id: trainingModule.id,
        title: trainingModule.title,
        description: trainingModule.description,
        learningObjectives: trainingModule.learningObjectives,
        estimatedDurationMinutes:
          trainingModule.estimatedDurationMinutes,

        status,
        progressPercentage,

        totalSections: moduleTotalSections,
        completedSections: moduleCompletedSections,
        remainingSections: moduleRemainingSections,

        startedAt: progress?.startedAt ?? null,
        completedAt: progress?.completedAt ?? null,

        requiredMaterialsCompleted,
        sections: sectionDetails,
      };
    });

    const overallProgress =
      totalSections > 0
        ? Math.round(
            (completedSections / totalSections) * 100,
          )
        : 0;

    // 8. Load future planned or in-progress training sessions.
    const now = new Date();

    const sessions =
      assignmentIds.length > 0
        ? await this.trainingSessionRepository.find({
            where: {
              assignmentId: In(assignmentIds),
              status: In([
                TrainingSessionStatus.PLANNED,
                TrainingSessionStatus.IN_PROGRESS,
              ]),
            },
            relations: {
              assignment: {
                trainingModule: true,
              },
            },
            order: {
              startDate: 'ASC',
              startTime: 'ASC',
            },
          })
        : [];

    const upcomingSessions = sessions
      .filter((session) => {
        const sessionDateTime = new Date(
          `${session.startDate}T${session.startTime || '00:00:00'}`,
        );

        return (
          !Number.isNaN(sessionDateTime.getTime()) &&
          sessionDateTime >= now
        );
      })
      .map((session) => ({
        id: session.id,
        assignmentId: session.assignmentId,
        moduleTitle:
          session.assignment?.trainingModule?.title ?? null,
        title: session.title,
        description: session.description,
        trainingType: session.trainingType,
        startDate: session.startDate,
        startTime: session.startTime,
        endDate: session.endDate,
        endTime: session.endTime,
        venue: session.venue,
        notes: session.notes,
        status: session.status,
      }));

    // 9. Load published assessments and the mentee's attempts.
    const publishedAssessments = trainingModuleIds.length
      ? await this.dataSource
          .getRepository(ModuleAssessment)
          .find({
            where: {
              trainingModuleId: In(trainingModuleIds),
              isPublished: true,
            },
            order: {
              createdAt: 'ASC',
            },
          })
      : [];

    const assessmentAttempts = progressIds.length
      ? await this.dataSource
          .getRepository(AssessmentAttempt)
          .find({
            where: {
              progressId: In(progressIds),
            },
            order: {
              createdAt: 'DESC',
            },
          })
      : [];

    const attemptsByProgress = new Map<
      string,
      AssessmentAttempt[]
    >();

    for (const attempt of assessmentAttempts) {
      const existing =
        attemptsByProgress.get(attempt.progressId) ?? [];

      existing.push(attempt);

      attemptsByProgress.set(
        attempt.progressId,
        existing,
      );
    }

    const moduleById = new Map(
      modules.map((module) => [module.id, module]),
    );

    const assignmentByModuleId = new Map(
      moduleAssignments.map((assignment) => [
        assignment.trainingModuleId,
        assignment,
      ]),
    );

    const assessmentItems = publishedAssessments.flatMap(
      (assessment) => {
        const assignment = assignmentByModuleId.get(
          assessment.trainingModuleId,
        );

        const progress = assignment
          ? progressByAssignment.get(assignment.id)
          : undefined;

        // An assessment is shown only for an assigned module with
        // a progress record belonging to this mentee.
        if (!assignment || !progress) {
          return [];
        }

        const attempts = (
          attemptsByProgress.get(progress.id) ?? []
        ).filter(
          (attempt) => attempt.assessmentId === assessment.id,
        );

        const latestAttempt = attempts[0] ?? null;

        const passedAttempt =
          attempts.find(
            (attempt) =>
              attempt.status === AttemptStatus.PASSED,
          ) ?? null;

        const module = moduleById.get(
          assessment.trainingModuleId,
        );

        const section = assessment.moduleSectionId
          ? module?.sections.find(
              (item) =>
                item.id === assessment.moduleSectionId,
            )
          : undefined;

        const isUnlocked =
          assessment.type === AssessmentType.FINAL_EXAM
            ? !!module && module.remainingSections === 0
            : !!section?.isUnlocked &&
              !!module?.requiredMaterialsCompleted;

        return [
          {
            id: assessment.id,
            title: assessment.title,
            description: assessment.description,
            type: assessment.type,
            trainingModuleId: assessment.trainingModuleId,
            moduleTitle: module?.title ?? null,
            moduleSectionId: assessment.moduleSectionId,
            sectionTitle: section?.title ?? null,
            passMark: Number(assessment.passMark),
            isUnlocked,
            isLocked: !isUnlocked,

            status: passedAttempt
              ? 'COMPLETED'
              : latestAttempt?.status ?? 'NOT_STARTED',

            attemptCount: attempts.length,

            latestAttempt: latestAttempt
              ? {
                  id: latestAttempt.id,
                  attemptNumber: latestAttempt.attemptNumber,
                  score: Number(latestAttempt.score),
                  passMark: Number(latestAttempt.passMark),
                  status: latestAttempt.status,
                  startedAt: latestAttempt.startedAt,
                  submittedAt: latestAttempt.submittedAt,
                }
              : null,

            passedAttempt: passedAttempt
              ? {
                  id: passedAttempt.id,
                  attemptNumber: passedAttempt.attemptNumber,
                  score: Number(passedAttempt.score),
                  submittedAt: passedAttempt.submittedAt,
                }
              : null,
          },
        ];
      },
    );

    const completedAssessments = assessmentItems.filter(
      (assessment) => assessment.status === 'COMPLETED',
    );

    const pendingAssessments = assessmentItems.filter(
      (assessment) => assessment.status !== 'COMPLETED',
    );

    const finalExamPassed = assessmentItems.some(
      (assessment) =>
        assessment.type === AssessmentType.FINAL_EXAM &&
        assessment.status === 'COMPLETED',
    );

    const hasFinalExam = assessmentItems.some(
      (assessment) =>
        assessment.type === AssessmentType.FINAL_EXAM,
    );

    const latestAssessment =
      [...assessmentItems]
        .filter((assessment) => assessment.latestAttempt)
        .sort((a, b) => {
          const aTime =
            a.latestAttempt?.submittedAt?.getTime() ??
            a.latestAttempt?.startedAt?.getTime() ??
            0;

          const bTime =
            b.latestAttempt?.submittedAt?.getTime() ??
            b.latestAttempt?.startedAt?.getTime() ??
            0;

          return bTime - aTime;
        })[0] ?? null;

    // 10. Return the dashboard.
    return {
      message: 'Mentee dashboard retrieved successfully',

      profile: {
        id: mentee.id,
        firstName: mentee.firstName,
        lastName: mentee.lastName,
        fullName: `${mentee.firstName} ${mentee.lastName}`,
        email: mentee.email,
        phoneNumber: mentee.phoneNumber,
        cadreId: mentee.cadreId,
        facilityId: organizationAssignment.facilityId,
        facilityName: facility?.name ?? null,
        status: mentee.status,
        joinedAt: mentee.createdAt,
      },

      cohort: {
        id: cohort.id,
        name: cohort.name,
        status: cohort.status,
        startDate: cohort.startDate,
        endDate: cohort.endDate,
        facilityId: cohort.facilityId,
        facilityName: cohort.facility?.name ?? null,
      },

      mentor: mentor
        ? {
            id: mentor.id,
            firstName: mentor.firstName,
            lastName: mentor.lastName,
            fullName: `${mentor.firstName} ${mentor.lastName}`,
            email: mentor.email,
            phoneNumber: mentor.phoneNumber,
          }
        : null,

      learningSummary: {
        totalModules: modules.length,
        completedModules,
        inProgressModules,
        notStartedModules,
        totalSections,
        completedSections,
        remainingSections: totalSections - completedSections,
        overallProgress,
      },

      modules,
      upcomingSessions,

      assessments: {
        pending: pendingAssessments,
        completed: completedAssessments,

        competency: {
          status: finalExamPassed
            ? 'ASSESSED'
            : hasFinalExam
              ? 'PENDING'
              : 'NOT_ASSESSED',

          totalAssessments: assessmentItems.length,
          completed: completedAssessments.length,
          pending: pendingAssessments.length,
          latestAssessment,
        },
      },
    };
  }
}
