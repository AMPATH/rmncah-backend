import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { CasesService } from '../cases/cases.service.js';
import { RecommendationEscalationsService } from '../recommendation-escalations/recommendation-escalations.service.js';
import { RecommendationEscalation } from '../recommendation-escalations/entities/recommendation-escalation.entity.js';
import {
  RecommendationEscalationStatus,
  RecommendationEscalationType,
} from '../recommendation-escalations/enums/recommendation-escalation.enum.js';
import { Case } from '../cases/entities/case.entity.js';
import { CaseStatusHistory } from '../cases/entities/case-status-history.entity.js';
import { CaseContributingFactor } from '../cases/entities/case-contributing-factor.entity.js';
import { CaseStatus } from '../cases/enums/case.enum.js';
import { CaseRecommendation } from '../recommendations/entities/case-recommendation.entity.js';
import { RecommendationCompletionSubmission } from '../recommendation-activities/entities/recommendation-completion-submission.entity.js';
import { RecommendationCompletionStatus } from '../recommendation-activities/enums/recommendation-completion-status.enum.js';

import { User } from '../../shared/users/entities/user.entity.js';
import { AccountStatus } from '../../shared/users/enum/users.enum.js';
import { UserOrganizationAssignment } from '../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';
import { OrganizationLevel } from '../../shared/user-organization-assignments/enum/organization-level.enum.js';

import { County } from '../../locations/counties/entities/county.entity.js';
import { SubCounty } from '../../locations/sub-counties/entities/sub-county.entity.js';
import { Facility } from '../../facilities/entities/facility.entity.js';
import { CommunityUnit } from '../../locations/community-units/entities/community-unit.entity.js';

import { CreateRecommendationAssignmentDto } from './dto/create-recommendation-assignment.dto.js';
import { ReassignRecommendationAssignmentDto } from './dto/reassign-recommendation-assignment.dto.js';
import { MoveRecommendationAssignmentDto } from './dto/move-recommendation-assignment.dto.js';
import { CaseRecommendationAssignment } from './entities/case-recommendation-assignment.entity.js';

import { AuditService } from '../../shared/audit/audit.service.js';
import { AuditAction } from '../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../shared/audit/enums/audit-module.enum.js';
import {
  RecommendationAssignmentLevel,
  RecommendationAssignmentStatus,
  RecommendationClassification,
} from './enums/recommendation-assignment.enum.js';

import { NotificationsService } from '../notifications/notifications.service.js';
import { NotificationRecipientsService } from '../notifications/notification-recipients.service.js';
import { NotificationLinks } from '../notifications/notification-links.js';
import {
  NotificationEvent,
  NotificationResourceType,
} from '../notifications/enums/notification.enum.js';

// Used to describe a move as an escalation or a de-escalation.
const LEVEL_RANK: Record<RecommendationAssignmentLevel, number> = {
  [RecommendationAssignmentLevel.COMMUNITY]: 0,
  [RecommendationAssignmentLevel.FACILITY]: 1,
  [RecommendationAssignmentLevel.SUB_COUNTY]: 2,
  [RecommendationAssignmentLevel.COUNTY]: 3,
};

@Injectable()
export class RecommendationAssignmentsService {
  private readonly logger = new Logger(RecommendationAssignmentsService.name);
  constructor(
    private readonly casesService: CasesService,
    private readonly notifications: NotificationsService,
    private readonly recipients: NotificationRecipientsService,
    private readonly recommendationEscalationsService: RecommendationEscalationsService,

    @InjectRepository(CaseRecommendation)
    private readonly recommendationRepository: Repository<CaseRecommendation>,

    @InjectRepository(CaseRecommendationAssignment)
    private readonly assignmentRepository: Repository<CaseRecommendationAssignment>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(UserOrganizationAssignment)
    private readonly userOrganizationAssignmentRepository: Repository<UserOrganizationAssignment>,

    @InjectRepository(County)
    private readonly countyRepository: Repository<County>,

    @InjectRepository(SubCounty)
    private readonly subCountyRepository: Repository<SubCounty>,

    @InjectRepository(Facility)
    private readonly facilityRepository: Repository<Facility>,

    @InjectRepository(CommunityUnit)
    private readonly communityUnitRepository: Repository<CommunityUnit>,

    private readonly audit: AuditService,
  ) {}

  async findEligibleAssignees(
    recommendationId: string,
    targetLevel: RecommendationAssignmentLevel,
    userId: string,
    organizationAssignmentId: string,
  ) {
    const recommendation = await this.recommendationRepository.findOne({
      where: { id: recommendationId },
    });

    if (!recommendation) {
      throw new NotFoundException('Recommendation was not found.');
    }

    // Enforce normal case scope except for the coordinator handling
    // an open escalation, whose escalation assignment provides access.
    const caseRecord = (await this.isHandlingCoordinator(
      recommendationId,
      userId,
    ))
      ? await this.recommendationRepository.manager
          .getRepository(Case)
          .findOneOrFail({ where: { id: recommendation.caseId } })
      : await this.casesService.findOne(
          recommendation.caseId,
          userId,
          organizationAssignmentId,
        );

    const responsibleFacilityId =
      caseRecord.responsibleFacilityId ?? caseRecord.facilityId;

    if (!responsibleFacilityId) {
      throw new BadRequestException(
        'The case does not have a responsible facility for organisation-level assignment.',
      );
    }

    // The Chair, the current holder (to escalate or de-escalate) or the
    // PCN Coordinator handling an open escalation may list eligible people.
    await this.assertCanChooseAssignees(
      recommendationId,
      userId,
      organizationAssignmentId,
      responsibleFacilityId,
    );

    const responsibleFacility = await this.facilityRepository.findOne({
      where: {
        id: responsibleFacilityId,
        isActive: true,
      },
      relations: {
        subCounty: {
          county: true,
        },
      },
    });

    if (
      !responsibleFacility ||
      !responsibleFacility.subCounty ||
      !responsibleFacility.subCounty.county
    ) {
      throw new BadRequestException(
        'The case responsible facility, subcounty, or county does not exist or is inactive.',
      );
    }

    const targetIdByLevel: Record<
      RecommendationAssignmentLevel,
      string | null
    > = {
      [RecommendationAssignmentLevel.COUNTY]:
        responsibleFacility.subCounty.countyId,
      [RecommendationAssignmentLevel.SUB_COUNTY]:
        responsibleFacility.subCountyId,
      [RecommendationAssignmentLevel.FACILITY]: responsibleFacility.id,
      [RecommendationAssignmentLevel.COMMUNITY]:
        caseRecord.communityUnitId ?? null,
    };

    const targetId = targetIdByLevel[targetLevel];

    if (!targetId) {
      throw new BadRequestException(
        'The selected target level is not available for this case.',
      );
    }

    // Reuse the same target validation as assignment creation/reassignment.
    await this.validateTarget(
      this.recommendationRepository.manager,
      caseRecord,
      targetLevel,
      targetId,
    );

    const levelByTarget: Record<
      RecommendationAssignmentLevel,
      OrganizationLevel
    > = {
      [RecommendationAssignmentLevel.COUNTY]: OrganizationLevel.COUNTY,
      [RecommendationAssignmentLevel.SUB_COUNTY]: OrganizationLevel.SUB_COUNTY,
      [RecommendationAssignmentLevel.FACILITY]: OrganizationLevel.FACILITY,
      [RecommendationAssignmentLevel.COMMUNITY]: OrganizationLevel.COMMUNITY,
    };

    const columnByTarget: Record<RecommendationAssignmentLevel, string> = {
      [RecommendationAssignmentLevel.COUNTY]: 'countyId',
      [RecommendationAssignmentLevel.SUB_COUNTY]: 'subCountyId',
      [RecommendationAssignmentLevel.FACILITY]: 'facilityId',
      [RecommendationAssignmentLevel.COMMUNITY]: 'communityUnitId',
    };

    const now = new Date();
    const assignments = await this.userOrganizationAssignmentRepository
      .createQueryBuilder('organizationAssignment')
      .innerJoinAndSelect('organizationAssignment.user', 'user')
      .where('organizationAssignment.level = :level', {
        level: levelByTarget[targetLevel],
      })
      .andWhere(
        `organizationAssignment.${columnByTarget[targetLevel]} = :targetId`,
        { targetId },
      )
      .andWhere('organizationAssignment.endDate IS NULL')
      .andWhere('organizationAssignment.startDate <= :now', { now })
      .andWhere('user.status = :activeStatus', {
        activeStatus: AccountStatus.ACTIVE,
      })
      .andWhere('user.deletedAt IS NULL')
      .orderBy('user.lastName', 'ASC')
      .addOrderBy('user.firstName', 'ASC')
      .getMany();

    return assignments.map((assignment) => ({
      organizationAssignmentId: assignment.id,
      userId: assignment.userId,
      firstName: assignment.user.firstName,
      lastName: assignment.user.lastName,
      email: assignment.user.email,
      phoneNumber: assignment.user.phoneNumber ?? null,
    }));
  }

  async createInitialAssignment(
    recommendationId: string,
    dto: CreateRecommendationAssignmentDto,
    userId: string,
    organizationAssignmentId: string,
  ) {
    const savedAssignment =
      await this.recommendationRepository.manager.transaction(
        async (manager) => {
          const recommendationRepository =
            manager.getRepository(CaseRecommendation);

          const assignmentRepository = manager.getRepository(
            CaseRecommendationAssignment,
          );

          // Lock the recommendation row to prevent concurrent initial assignments.
          const recommendation = await recommendationRepository.findOne({
            where: { id: recommendationId },
            lock: { mode: 'pessimistic_write' },
          });

          if (!recommendation) {
            throw new NotFoundException('Recommendation was not found.');
          }

          // Verify that the Chair can access the case through their active assignment.
          await this.casesService.findOne(
            recommendation.caseId,
            userId,
            organizationAssignmentId,
          );

          const caseRecord = await manager
            .getRepository(Case)
            .createQueryBuilder('case')
            .setLock('pessimistic_write')
            .where('case.id = :caseId', { caseId: recommendation.caseId })
            .getOne();

          if (!caseRecord) {
            throw new NotFoundException(
              'The recommendation case was not found.',
            );
          }

          const facilityId =
            caseRecord.responsibleFacilityId ?? caseRecord.facilityId;

          if (!facilityId) {
            throw new ConflictException(
              'The case has no responsible facility. A Facility MPDSR Chair cannot be identified.',
            );
          }

          await this.casesService.assertFacilityChair(
            manager,
            userId,
            organizationAssignmentId,
            facilityId,
          );

          if (
            caseRecord.status !== CaseStatus.REVIEW_COMPLETED &&
            caseRecord.status !== CaseStatus.RESPONSE_IN_PROGRESS
          ) {
            throw new BadRequestException(
              'Recommendations can only be assigned after review finalisation and before the case is closed or voided.',
            );
          }

          if (
            !recommendation.isActive ||
            !recommendation.recommendation?.trim()
          ) {
            throw new BadRequestException(
              'Only active recommendations with valid wording can be assigned.',
            );
          }

          // A recommendation can only be assigned while its linked gap is active.
          const caseFactor = await manager
            .getRepository(CaseContributingFactor)
            .findOne({
              where: {
                id: recommendation.caseContributingFactorId,
                caseId: recommendation.caseId,
                isActive: true,
              },
            });

          if (!caseFactor) {
            throw new BadRequestException(
              'A recommendation linked to a removed or missing contributing factor cannot be assigned.',
            );
          }

          // Initial assignment is allowed only once.
          // Later transfers must use the reassignment workflow.
          const existingAssignment = await assignmentRepository.findOne({
            where: { recommendationId },
          });

          if (existingAssignment) {
            throw new ConflictException(
              'This recommendation already has assignment history. Use the reassignment workflow instead.',
            );
          }

          const targetId = this.getTargetId(dto);

          await this.validateTarget(
            manager,
            caseRecord,
            dto.targetLevel,
            targetId,
          );

          const responsibleUser = await this.userRepository.findOne({
            where: {
              id: dto.responsibleUserId,
              status: AccountStatus.ACTIVE,
            },
          });

          if (!responsibleUser) {
            throw new BadRequestException(
              'The responsible person must have an active user account.',
            );
          }

          await this.validateResponsiblePerson(
            manager,
            responsibleUser.id,
            dto.targetLevel,
            targetId,
          );

          const assignmentDate = this.getNairobiDate();

          this.validateDueDate(dto.classification, assignmentDate, dto.dueDate);

          const status =
            dto.targetLevel === RecommendationAssignmentLevel.COMMUNITY ||
            dto.targetLevel === RecommendationAssignmentLevel.FACILITY
              ? RecommendationAssignmentStatus.ACTIVE
              : RecommendationAssignmentStatus.PENDING_ACCEPTANCE;

          const assignment = assignmentRepository.create({
            recommendationId,
            classification: dto.classification,
            targetLevel: dto.targetLevel,
            countyId:
              dto.targetLevel === RecommendationAssignmentLevel.COUNTY
                ? targetId
                : null,
            subCountyId:
              dto.targetLevel === RecommendationAssignmentLevel.SUB_COUNTY
                ? targetId
                : null,
            facilityId:
              dto.targetLevel === RecommendationAssignmentLevel.FACILITY
                ? targetId
                : null,
            communityUnitId:
              dto.targetLevel === RecommendationAssignmentLevel.COMMUNITY
                ? targetId
                : null,
            responsibleUserId: responsibleUser.id,
            assignedBy: userId,
            dueDate: dto.dueDate,
            instructions: dto.instructions?.trim() || null,
            status,
            previousAssignmentId: null,
          });

          const savedAssignment = await assignmentRepository.save(assignment);

          await this.audit.record(
            {
              module: AuditModule.MPDSR,
              action: AuditAction.CREATED,
              actorUserId: userId,
              entityType: 'RECOMMENDATION_ASSIGNMENT',
              entityId: savedAssignment.id,
              description: 'MPDSR recommendation assigned',
              afterValues: {
                status: savedAssignment.status,
                targetLevel: savedAssignment.targetLevel,
              },
              metadata: {
                recommendationId,
                responsibleUserId: responsibleUser.id,
              },
            },
            manager,
          );

          if (
            status === RecommendationAssignmentStatus.ACTIVE &&
            caseRecord.status === CaseStatus.REVIEW_COMPLETED
          ) {
            const previousStatus = caseRecord.status;
            caseRecord.status = CaseStatus.RESPONSE_IN_PROGRESS;
            await manager.getRepository(Case).save(caseRecord);

            const historyRepository = manager.getRepository(CaseStatusHistory);
            await historyRepository.save(
              historyRepository.create({
                caseId: caseRecord.id,
                fromStatus: previousStatus,
                toStatus: CaseStatus.RESPONSE_IN_PROGRESS,
                changedBy: userId,
                reason: 'Recommendation implementation started.',
                remarks: null,
              }),
            );

            await this.audit.record(
              {
                module: AuditModule.MPDSR,
                action: AuditAction.UPDATED,
                actorUserId: userId,
                entityType: 'CASE',
                entityId: caseRecord.id,
                description: 'MPDSR case response started',
                beforeValues: { status: previousStatus },
                afterValues: { status: CaseStatus.RESPONSE_IN_PROGRESS },
              },
              manager,
            );
          }

          return savedAssignment;
        },
      );

    await this.notifyAssignmentCreated(savedAssignment.id);
    return savedAssignment;
  }

  async findAssignmentHistory(
    recommendationId: string,
    userId: string,
    organizationAssignmentId: string,
  ) {
    const recommendation = await this.recommendationRepository.findOne({
      where: { id: recommendationId },
    });

    if (!recommendation) {
      throw new NotFoundException('Recommendation was not found.');
    }

    const caseRecord = await this.casesService.findOne(
      recommendation.caseId,
      userId,
      organizationAssignmentId,
    );

    const assignments = await this.assignmentRepository
      .createQueryBuilder('assignment')
      .leftJoin('assignment.responsibleUser', 'responsibleUser')
      .addSelect([
        'responsibleUser.id',
        'responsibleUser.firstName',
        'responsibleUser.lastName',
        'responsibleUser.email',
      ])
      .leftJoin('assignment.assigner', 'assigner')
      .addSelect([
        'assigner.id',
        'assigner.firstName',
        'assigner.lastName',
        'assigner.email',
      ])
      .leftJoin('assignment.acceptedByUser', 'acceptedByUser')
      .addSelect([
        'acceptedByUser.id',
        'acceptedByUser.firstName',
        'acceptedByUser.lastName',
        'acceptedByUser.email',
      ])
      .leftJoin('assignment.declinedByUser', 'declinedByUser')
      .addSelect([
        'declinedByUser.id',
        'declinedByUser.firstName',
        'declinedByUser.lastName',
        'declinedByUser.email',
      ])
      .leftJoin('assignment.county', 'county')
      .addSelect(['county.id', 'county.name', 'county.code'])
      .leftJoin('assignment.subCounty', 'subCounty')
      .addSelect(['subCounty.id', 'subCounty.name', 'subCounty.code'])
      .leftJoin('assignment.facility', 'facility')
      .addSelect(['facility.id', 'facility.name', 'facility.mflCode'])
      .leftJoin('assignment.communityUnit', 'communityUnit')
      .addSelect([
        'communityUnit.id',
        'communityUnit.name',
        'communityUnit.code',
      ])
      .where('assignment.recommendationId = :recommendationId', {
        recommendationId,
      })
      .orderBy('assignment.createdAt', 'ASC')
      .getMany();

    return {
      recommendation: {
        id: recommendation.id,
        caseId: recommendation.caseId,
        caseNumber: caseRecord.caseNumber,
        recommendation: recommendation.recommendation,
        isActive: recommendation.isActive,
        source: recommendation.source,
      },
      assignments,
    };
  }

  async reassignAssignment(
    assignmentId: string,
    dto: ReassignRecommendationAssignmentDto,
    userId: string,
    organizationAssignmentId: string | null,
  ) {
    const reason = dto.reason?.trim();

    if (!reason || reason.length < 3) {
      throw new BadRequestException(
        'A reassignment reason of at least three characters is required.',
      );
    }

    const replacementAssignment =
      await this.assignmentRepository.manager.transaction(async (manager) => {
        const assignmentRepository = manager.getRepository(
          CaseRecommendationAssignment,
        );

        // Lock the previous assignment so concurrent handovers cannot both proceed.
        const previousAssignment = await assignmentRepository.findOne({
          where: { id: assignmentId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!previousAssignment) {
          throw new NotFoundException(
            'Recommendation assignment was not found.',
          );
        }

        const pendingCompletion = await manager
          .getRepository(RecommendationCompletionSubmission)
          .findOne({
            where: {
              assignmentId: previousAssignment.id,
              status: RecommendationCompletionStatus.PENDING,
            },
            select: { id: true },
          });

        if (pendingCompletion) {
          throw new ConflictException(
            'This assignment has a completion submission awaiting Chair verification. Verify or return the submission before reassignment.',
          );
        }

        const allowedStatuses = [
          RecommendationAssignmentStatus.ACTIVE,
          RecommendationAssignmentStatus.PENDING_ACCEPTANCE,
          RecommendationAssignmentStatus.DECLINED,
          RecommendationAssignmentStatus.ESCALATED,
        ];

        if (!allowedStatuses.includes(previousAssignment.status)) {
          throw new ConflictException(
            'Only active, pending acceptance, declined or escalated assignments can be reassigned.',
          );
        }

        const recommendation = await manager
          .getRepository(CaseRecommendation)
          .findOne({
            where: { id: previousAssignment.recommendationId },
            lock: { mode: 'pessimistic_write' },
          });

        if (!recommendation) {
          throw new NotFoundException('Recommendation was not found.');
        }

        if (
          !recommendation.isActive ||
          !recommendation.recommendation?.trim()
        ) {
          throw new BadRequestException(
            'This recommendation is inactive and cannot be reassigned.',
          );
        }

        const caseFactor = await manager
          .getRepository(CaseContributingFactor)
          .findOne({
            where: {
              id: recommendation.caseContributingFactorId,
              caseId: recommendation.caseId,
              isActive: true,
            },
          });

        if (!caseFactor) {
          throw new BadRequestException(
            'The contributing factor linked to this recommendation is inactive. The assignment cannot be reassigned.',
          );
        }

        // Lock the case while validating its workflow status.
        const caseRecord = await manager
          .getRepository(Case)
          .createQueryBuilder('case')
          .setLock('pessimistic_write')
          .where('case.id = :caseId', { caseId: recommendation.caseId })
          .getOne();

        if (!caseRecord) {
          throw new NotFoundException('The recommendation case was not found.');
        }

        const facilityId =
          caseRecord.responsibleFacilityId ?? caseRecord.facilityId ?? null;

        await this.recommendationEscalationsService.assertCanReassignAssignment(
          manager,
          assignmentId,
          userId,
          organizationAssignmentId ?? null,
          facilityId,
        );

        if (
          caseRecord.status !== CaseStatus.REVIEW_COMPLETED &&
          caseRecord.status !== CaseStatus.RESPONSE_IN_PROGRESS
        ) {
          throw new BadRequestException(
            'Recommendations can only be reassigned while the case is awaiting or undergoing implementation.',
          );
        }

        // An assignment with a successor is no longer the current assignment.
        // This avoids relying on timestamp ordering, which may be ambiguous
        // when multiple records are created within the same second.
        const existingSuccessor = await assignmentRepository.findOne({
          where: { previousAssignmentId: previousAssignment.id },
          select: { id: true },
        });

        if (existingSuccessor) {
          throw new ConflictException(
            'Only the current assignment in the recommendation history can be reassigned.',
          );
        }

        const targetId = this.getTargetId(dto);

        await this.validateTarget(
          manager,
          caseRecord,
          dto.targetLevel,
          targetId,
        );

        const responsibleUser = await manager.getRepository(User).findOne({
          where: {
            id: dto.responsibleUserId,
            status: AccountStatus.ACTIVE,
          },
        });

        if (!responsibleUser) {
          throw new BadRequestException(
            'The new responsible person must have an active user account.',
          );
        }

        await this.validateResponsiblePerson(
          manager,
          responsibleUser.id,
          dto.targetLevel,
          targetId,
        );

        // Overdue work is redone with a new completion date.
        const overdueEscalation = await manager
          .getRepository(RecommendationEscalation)
          .findOne({
            where: {
              assignmentId: previousAssignment.id,
              type: RecommendationEscalationType.OVERDUE,
              status: RecommendationEscalationStatus.OPEN,
            },
            select: { id: true },
          });

        let dueDate = previousAssignment.dueDate;

        if (overdueEscalation) {
          if (!dto.dueDate) {
            throw new BadRequestException(
              'This recommendation is overdue. Set a new completion date when reassigning it.',
            );
          }

          this.validateDueDate(
            previousAssignment.classification,
            this.getNairobiDate(),
            dto.dueDate,
          );
          dueDate = dto.dueDate;
        } else if (dto.dueDate && dto.dueDate !== previousAssignment.dueDate) {
          throw new BadRequestException(
            'A new completion date can only be set when the recommendation is overdue.',
          );
        }

        // Taking the work on yourself (PCN Coordinator or Chair) starts it
        // straight away; otherwise the level decides if acceptance is needed.
        const replacementStatus =
          responsibleUser.id === userId ||
          dto.targetLevel === RecommendationAssignmentLevel.FACILITY ||
          dto.targetLevel === RecommendationAssignmentLevel.COMMUNITY
            ? RecommendationAssignmentStatus.ACTIVE
            : RecommendationAssignmentStatus.PENDING_ACCEPTANCE;

        const replacement = assignmentRepository.create({
          recommendationId: previousAssignment.recommendationId,
          classification: previousAssignment.classification,
          targetLevel: dto.targetLevel,
          countyId:
            dto.targetLevel === RecommendationAssignmentLevel.COUNTY
              ? targetId
              : null,
          subCountyId:
            dto.targetLevel === RecommendationAssignmentLevel.SUB_COUNTY
              ? targetId
              : null,
          facilityId:
            dto.targetLevel === RecommendationAssignmentLevel.FACILITY
              ? targetId
              : null,
          communityUnitId:
            dto.targetLevel === RecommendationAssignmentLevel.COMMUNITY
              ? targetId
              : null,
          responsibleUserId: responsibleUser.id,
          assignedBy: userId,
          dueDate,
          redoCount:
            (previousAssignment.redoCount ?? 0) + (overdueEscalation ? 1 : 0),
          instructions:
            dto.instructions === undefined
              ? previousAssignment.instructions
              : dto.instructions.trim() || null,
          reassignmentReason: reason,
          declineReason: null,
          status: replacementStatus,
          previousAssignmentId: previousAssignment.id,
        });

        // Resolve every open escalation attached to the replaced assignment.
        await this.recommendationEscalationsService.resolveAllOpenForAssignment(
          manager,
          previousAssignment.id,
          userId,
          'Assignment was reassigned.',
        );

        // Preserve declineReason and declinedAt as historical information.
        previousAssignment.status = RecommendationAssignmentStatus.SUPERSEDED;
        await assignmentRepository.save(previousAssignment);

        const savedReplacement = await assignmentRepository.save(replacement);

        await this.audit.record(
          {
            module: AuditModule.MPDSR,
            action: AuditAction.UPDATED,
            actorUserId: userId,
            entityType: 'RECOMMENDATION_ASSIGNMENT',
            entityId: previousAssignment.id,
            description: 'MPDSR recommendation assignment reassigned',
            beforeValues: { status: RecommendationAssignmentStatus.ACTIVE },
            afterValues: {
              status: RecommendationAssignmentStatus.SUPERSEDED,
              newAssignmentId: savedReplacement.id,
              newResponsibleUserId: savedReplacement.responsibleUserId,
            },
          },
          manager,
        );

        return savedReplacement;
      });

    await this.notifyAssignmentCreated(replacementAssignment.id);
    return replacementAssignment;
  }

  /**
   * The current holder escalates or de-escalates the work to another
   * level, with a reason. The new person accepts it at sub-county and
   * county level; at facility and community level it starts straight away.
   */
  async moveAssignment(
    assignmentId: string,
    dto: MoveRecommendationAssignmentDto,
    userId: string,
    organizationAssignmentId: string,
  ) {
    const reason = dto.reason?.trim();

    if (!reason || reason.length < 3) {
      throw new BadRequestException(
        'A reason of at least three characters is required to escalate or de-escalate.',
      );
    }

    const moved = await this.assignmentRepository.manager.transaction(
      async (manager) => {
        const assignmentRepository = manager.getRepository(
          CaseRecommendationAssignment,
        );

        const previousAssignment = await assignmentRepository.findOne({
          where: { id: assignmentId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!previousAssignment) {
          throw new NotFoundException(
            'Recommendation assignment was not found.',
          );
        }

        if (previousAssignment.responsibleUserId !== userId) {
          throw new ForbiddenException(
            'Only the current responsible person can escalate or de-escalate this recommendation.',
          );
        }

        if (
          previousAssignment.status !==
            RecommendationAssignmentStatus.PENDING_ACCEPTANCE &&
          previousAssignment.status !== RecommendationAssignmentStatus.ACTIVE
        ) {
          throw new ConflictException(
            'Only work waiting for acceptance or in progress can be escalated or de-escalated.',
          );
        }

        await this.assertActingAsTarget(
          manager,
          previousAssignment,
          userId,
          organizationAssignmentId,
        );

        const pendingCompletion = await manager
          .getRepository(RecommendationCompletionSubmission)
          .findOne({
            where: {
              assignmentId: previousAssignment.id,
              status: RecommendationCompletionStatus.PENDING,
            },
            select: { id: true },
          });

        if (pendingCompletion) {
          throw new ConflictException(
            'Completion evidence is waiting for Chair verification. It cannot be escalated or de-escalated now.',
          );
        }

        const existingSuccessor = await assignmentRepository.findOne({
          where: { previousAssignmentId: previousAssignment.id },
          select: { id: true },
        });

        if (existingSuccessor) {
          throw new ConflictException(
            'Only the current assignment in the recommendation history can be moved.',
          );
        }

        const recommendation = await manager
          .getRepository(CaseRecommendation)
          .findOne({
            where: { id: previousAssignment.recommendationId },
            lock: { mode: 'pessimistic_write' },
          });

        if (!recommendation || !recommendation.isActive) {
          throw new BadRequestException(
            'This recommendation is inactive and cannot be moved.',
          );
        }

        const caseRecord = await manager
          .getRepository(Case)
          .createQueryBuilder('case')
          .setLock('pessimistic_write')
          .where('case.id = :caseId', { caseId: recommendation.caseId })
          .getOne();

        if (!caseRecord) {
          throw new NotFoundException('The recommendation case was not found.');
        }

        if (
          caseRecord.status !== CaseStatus.REVIEW_COMPLETED &&
          caseRecord.status !== CaseStatus.RESPONSE_IN_PROGRESS
        ) {
          throw new BadRequestException(
            'Recommendations can only be moved while the case is awaiting or undergoing implementation.',
          );
        }

        if (dto.responsibleUserId === userId) {
          throw new BadRequestException(
            'Choose someone else to hand this recommendation to.',
          );
        }

        const targetId = this.getTargetId(dto);

        await this.validateTarget(
          manager,
          caseRecord,
          dto.targetLevel,
          targetId,
        );

        const responsibleUser = await manager.getRepository(User).findOne({
          where: {
            id: dto.responsibleUserId,
            status: AccountStatus.ACTIVE,
          },
        });

        if (!responsibleUser) {
          throw new BadRequestException(
            'The new responsible person must have an active user account.',
          );
        }

        await this.validateResponsiblePerson(
          manager,
          responsibleUser.id,
          dto.targetLevel,
          targetId,
        );

        const replacement = assignmentRepository.create({
          recommendationId: previousAssignment.recommendationId,
          classification: previousAssignment.classification,
          targetLevel: dto.targetLevel,
          ...this.targetColumns(dto.targetLevel, targetId),
          responsibleUserId: responsibleUser.id,
          assignedBy: userId,
          dueDate: previousAssignment.dueDate,
          redoCount: previousAssignment.redoCount ?? 0,
          instructions:
            dto.instructions === undefined
              ? previousAssignment.instructions
              : dto.instructions.trim() || null,
          reassignmentReason: reason,
          declineReason: null,
          status:
            dto.targetLevel === RecommendationAssignmentLevel.FACILITY ||
            dto.targetLevel === RecommendationAssignmentLevel.COMMUNITY
              ? RecommendationAssignmentStatus.ACTIVE
              : RecommendationAssignmentStatus.PENDING_ACCEPTANCE,
          previousAssignmentId: previousAssignment.id,
        });

        await this.recommendationEscalationsService.resolveAllOpenForAssignment(
          manager,
          previousAssignment.id,
          userId,
          'The responsible person escalated or de-escalated the assignment.',
        );

        previousAssignment.status = RecommendationAssignmentStatus.SUPERSEDED;
        await assignmentRepository.save(previousAssignment);

        const saved = await assignmentRepository.save(replacement);

        const isEscalation =
          LEVEL_RANK[dto.targetLevel] > LEVEL_RANK[previousAssignment.targetLevel];

        await this.audit.record(
          {
            module: AuditModule.MPDSR,
            action: AuditAction.ESCALATED,
            actorUserId: userId,
            entityType: 'RECOMMENDATION_ASSIGNMENT',
            entityId: previousAssignment.id,
            description: isEscalation
              ? 'MPDSR recommendation assignment escalated to a higher level'
              : 'MPDSR recommendation assignment de-escalated to a lower level',
            beforeValues: { targetLevel: previousAssignment.targetLevel },
            afterValues: {
              targetLevel: saved.targetLevel,
              newAssignmentId: saved.id,
              newResponsibleUserId: saved.responsibleUserId,
            },
          },
          manager,
        );

        return { saved, fromLevel: previousAssignment.targetLevel };
      },
    );

    await this.notifyAssignmentCreated(moved.saved.id);
    await this.notifyAssignmentMoved(moved.saved.id, moved.fromLevel);

    return moved.saved;
  }

  async acceptAssignment(
    assignmentId: string,
    userId: string,
    organizationAssignmentId: string,
  ) {
    return this.respondToAssignment(
      assignmentId,
      userId,
      organizationAssignmentId,
      RecommendationAssignmentStatus.ACTIVE,
    );
  }

  async declineAssignment(
    assignmentId: string,
    reason: string,
    userId: string,
    organizationAssignmentId: string,
  ) {
    const trimmedReason = reason?.trim();

    if (!trimmedReason || trimmedReason.length < 3) {
      throw new BadRequestException(
        'A decline reason of at least three characters is required.',
      );
    }

    return this.respondToAssignment(
      assignmentId,
      userId,
      organizationAssignmentId,
      RecommendationAssignmentStatus.DECLINED,
      trimmedReason,
    );
  }

  private async respondToAssignment(
    assignmentId: string,
    userId: string,
    organizationAssignmentId: string,
    newStatus:
      | RecommendationAssignmentStatus.ACTIVE
      | RecommendationAssignmentStatus.DECLINED,
    declineReason: string | null = null,
  ) {
    const savedAssignment = await this.assignmentRepository.manager.transaction(
      async (manager) => {
        const assignmentRepository = manager.getRepository(
          CaseRecommendationAssignment,
        );

        const assignment = await assignmentRepository.findOne({
          where: { id: assignmentId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!assignment) {
          throw new NotFoundException(
            'Recommendation assignment was not found.',
          );
        }

        if (assignment.responsibleUserId !== userId) {
          throw new ForbiddenException(
            'Only the currently assigned responsible person can respond to this assignment.',
          );
        }

        if (
          assignment.status !==
          RecommendationAssignmentStatus.PENDING_ACCEPTANCE
        ) {
          throw new ConflictException(
            'Only assignments pending acceptance can be accepted or declined.',
          );
        }

        const now = new Date();
        const selectedOrganizationAssignment = await manager
          .getRepository(UserOrganizationAssignment)
          .createQueryBuilder('organizationAssignment')
          .where('organizationAssignment.id = :organizationAssignmentId', {
            organizationAssignmentId,
          })
          .andWhere('organizationAssignment.userId = :userId', { userId })
          .andWhere('organizationAssignment.endDate IS NULL')
          .andWhere('organizationAssignment.startDate <= :now', { now })
          .getOne();

        if (
          !selectedOrganizationAssignment ||
          !this.organizationAssignmentMatchesTarget(
            selectedOrganizationAssignment,
            assignment,
          )
        ) {
          throw new ForbiddenException(
            'Your selected active organisation assignment must match this recommendation assignment target.',
          );
        }

        let caseRecord: Case | null = null;

        if (newStatus === RecommendationAssignmentStatus.ACTIVE) {
          const recommendation = await manager
            .getRepository(CaseRecommendation)
            .findOne({
              where: { id: assignment.recommendationId },
            });

          if (!recommendation) {
            throw new NotFoundException('The recommendation was not found.');
          }

          caseRecord = await manager
            .getRepository(Case)
            .createQueryBuilder('case')
            .setLock('pessimistic_write')
            .where('case.id = :caseId', { caseId: recommendation.caseId })
            .getOne();

          if (!caseRecord) {
            throw new NotFoundException(
              'The recommendation case was not found.',
            );
          }

          if (
            caseRecord.status !== CaseStatus.REVIEW_COMPLETED &&
            caseRecord.status !== CaseStatus.RESPONSE_IN_PROGRESS
          ) {
            throw new ConflictException(
              'This case is not in a state that allows recommendation implementation to start.',
            );
          }
        }

        assignment.status = newStatus;

        assignment.acceptedBy =
          newStatus === RecommendationAssignmentStatus.ACTIVE ? userId : null;

        assignment.acceptedAt =
          newStatus === RecommendationAssignmentStatus.ACTIVE ? now : null;

        assignment.declinedBy =
          newStatus === RecommendationAssignmentStatus.DECLINED ? userId : null;

        assignment.declinedAt =
          newStatus === RecommendationAssignmentStatus.DECLINED ? now : null;

        assignment.declineReason =
          newStatus === RecommendationAssignmentStatus.DECLINED
            ? declineReason
            : null;

        const savedAssignment = await assignmentRepository.save(assignment);

        await this.audit.record(
          {
            module: AuditModule.MPDSR,
            action:
              newStatus === RecommendationAssignmentStatus.ACTIVE
                ? AuditAction.APPROVED
                : AuditAction.REJECTED,
            actorUserId: userId,
            entityType: 'RECOMMENDATION_ASSIGNMENT',
            entityId: savedAssignment.id,
            description:
              newStatus === RecommendationAssignmentStatus.ACTIVE
                ? 'MPDSR recommendation assignment accepted'
                : 'MPDSR recommendation assignment declined',
            afterValues: {
              status: savedAssignment.status,
              declineReason: savedAssignment.declineReason,
            },
          },
          manager,
        );

        if (newStatus === RecommendationAssignmentStatus.ACTIVE) {
          await this.recommendationEscalationsService.resolveUnacceptedForAssignment(
            manager,
            assignment.id,
            userId,
            'Assignment was accepted.',
          );
        }

        if (
          newStatus === RecommendationAssignmentStatus.ACTIVE &&
          caseRecord?.status === CaseStatus.REVIEW_COMPLETED
        ) {
          const previousStatus = caseRecord.status;
          caseRecord.status = CaseStatus.RESPONSE_IN_PROGRESS;
          await manager.getRepository(Case).save(caseRecord);

          const historyRepository = manager.getRepository(CaseStatusHistory);
          await historyRepository.save(
            historyRepository.create({
              caseId: caseRecord.id,
              fromStatus: previousStatus,
              toStatus: CaseStatus.RESPONSE_IN_PROGRESS,
              changedBy: userId,
              reason: 'Recommendation implementation started.',
              remarks: null,
            }),
          );

          await this.audit.record(
            {
              module: AuditModule.MPDSR,
              action: AuditAction.UPDATED,
              actorUserId: userId,
              entityType: 'CASE',
              entityId: caseRecord.id,
              description: 'MPDSR case response started',
              beforeValues: { status: previousStatus },
              afterValues: { status: CaseStatus.RESPONSE_IN_PROGRESS },
            },
            manager,
          );
        }

        return savedAssignment;
      },
    );

    if (newStatus === RecommendationAssignmentStatus.ACTIVE) {
      await this.notifyAssignmentAccepted(savedAssignment.id);
    } else if (newStatus === RecommendationAssignmentStatus.DECLINED) {
      await this.notifyAssignmentDeclined(savedAssignment.id);
    }

    return savedAssignment;
  }

  /** The selected organisation assignment must be the one the work sits at. */
  private async assertActingAsTarget(
    manager: EntityManager,
    assignment: CaseRecommendationAssignment,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<void> {
    const now = new Date();

    const selected = organizationAssignmentId
      ? await manager
          .getRepository(UserOrganizationAssignment)
          .createQueryBuilder('organizationAssignment')
          .where('organizationAssignment.id = :organizationAssignmentId', {
            organizationAssignmentId,
          })
          .andWhere('organizationAssignment.userId = :userId', { userId })
          .andWhere('organizationAssignment.endDate IS NULL')
          .andWhere('organizationAssignment.startDate <= :now', { now })
          .getOne()
      : null;

    if (
      !selected ||
      !this.organizationAssignmentMatchesTarget(selected, assignment)
    ) {
      throw new ForbiddenException(
        'Your selected active organisation assignment must match this recommendation assignment target.',
      );
    }
  }

  // The PCN Coordinator assigned to an open escalation of the current assignment.
  private async isHandlingCoordinator(
    recommendationId: string,
    userId: string,
  ): Promise<boolean> {
    const manager = this.recommendationRepository.manager;

    const current = await manager
      .getRepository(CaseRecommendationAssignment)
      .createQueryBuilder('assignment')
      .leftJoin(
        CaseRecommendationAssignment,
        'successor',
        'successor.previousAssignmentId = assignment.id',
      )
      .where('assignment.recommendationId = :recommendationId', {
        recommendationId,
      })
      .andWhere('successor.id IS NULL')
      .getOne();

    if (!current) return false;

    const escalation = await manager
      .getRepository(RecommendationEscalation)
      .findOne({
        where: {
          assignmentId: current.id,
          status: RecommendationEscalationStatus.OPEN,
          assignedCoordinatorUserId: userId,
        },
        select: { id: true },
      });

    return Boolean(escalation);
  }

  /**
   * Who may list eligible people: the Facility MPDSR Chair, the current
   * holder, or the PCN Coordinator handling an open escalation.
   */
  private async assertCanChooseAssignees(
    recommendationId: string,
    userId: string,
    organizationAssignmentId: string,
    facilityId: string,
  ): Promise<void> {
    const manager = this.recommendationRepository.manager;

    try {
      await this.casesService.assertFacilityChair(
        manager,
        userId,
        organizationAssignmentId,
        facilityId,
      );
      return;
    } catch (error) {
      if (!(error instanceof ForbiddenException)) throw error;
    }

    // The current assignment is the one without a successor.
    const current = await manager
      .getRepository(CaseRecommendationAssignment)
      .createQueryBuilder('assignment')
      .leftJoin(
        CaseRecommendationAssignment,
        'successor',
        'successor.previousAssignmentId = assignment.id',
      )
      .where('assignment.recommendationId = :recommendationId', {
        recommendationId,
      })
      .andWhere('successor.id IS NULL')
      .getOne();

    if (current) {
      if (
        current.responsibleUserId === userId &&
        (current.status === RecommendationAssignmentStatus.PENDING_ACCEPTANCE ||
          current.status === RecommendationAssignmentStatus.ACTIVE)
      ) {
        return;
      }

      const escalation = await manager
        .getRepository(RecommendationEscalation)
        .findOne({
          where: {
            assignmentId: current.id,
            status: RecommendationEscalationStatus.OPEN,
            assignedCoordinatorUserId: userId,
          },
          select: { id: true },
        });

      if (escalation) return;
    }

    throw new ForbiddenException(
      'Only the Facility MPDSR Chair, the current responsible person or the PCN Coordinator handling an escalation can list eligible people.',
    );
  }

  private targetColumns(
    targetLevel: RecommendationAssignmentLevel,
    targetId: string,
  ) {
    return {
      countyId:
        targetLevel === RecommendationAssignmentLevel.COUNTY ? targetId : null,
      subCountyId:
        targetLevel === RecommendationAssignmentLevel.SUB_COUNTY
          ? targetId
          : null,
      facilityId:
        targetLevel === RecommendationAssignmentLevel.FACILITY
          ? targetId
          : null,
      communityUnitId:
        targetLevel === RecommendationAssignmentLevel.COMMUNITY
          ? targetId
          : null,
    };
  }

  private organizationAssignmentMatchesTarget(
    organizationAssignment: UserOrganizationAssignment,
    assignment: CaseRecommendationAssignment,
  ): boolean {
    switch (assignment.targetLevel) {
      case RecommendationAssignmentLevel.COUNTY:
        return (
          organizationAssignment.level === OrganizationLevel.COUNTY &&
          organizationAssignment.countyId === assignment.countyId
        );

      case RecommendationAssignmentLevel.SUB_COUNTY:
        return (
          organizationAssignment.level === OrganizationLevel.SUB_COUNTY &&
          organizationAssignment.subCountyId === assignment.subCountyId
        );

      case RecommendationAssignmentLevel.FACILITY:
        return (
          organizationAssignment.level === OrganizationLevel.FACILITY &&
          organizationAssignment.facilityId === assignment.facilityId
        );

      case RecommendationAssignmentLevel.COMMUNITY:
        return (
          organizationAssignment.level === OrganizationLevel.COMMUNITY &&
          organizationAssignment.communityUnitId === assignment.communityUnitId
        );
    }

    return false;
  }

  private getTargetId(dto: {
    targetLevel: RecommendationAssignmentLevel;
    countyId?: string;
    subCountyId?: string;
    facilityId?: string;
    communityUnitId?: string;
  }): string {
    const targets = [
      dto.countyId,
      dto.subCountyId,
      dto.facilityId,
      dto.communityUnitId,
    ].filter((value): value is string => Boolean(value));

    if (targets.length !== 1) {
      throw new BadRequestException(
        'Exactly one target organisation ID must be supplied.',
      );
    }

    const expectedTarget = {
      [RecommendationAssignmentLevel.COUNTY]: dto.countyId,
      [RecommendationAssignmentLevel.SUB_COUNTY]: dto.subCountyId,
      [RecommendationAssignmentLevel.FACILITY]: dto.facilityId,
      [RecommendationAssignmentLevel.COMMUNITY]: dto.communityUnitId,
    }[dto.targetLevel];

    if (!expectedTarget || targets[0] !== expectedTarget) {
      throw new BadRequestException(
        'The supplied organisation ID must match the selected target level.',
      );
    }

    return expectedTarget;
  }

  private async validateTarget(
    manager: EntityManager,
    caseRecord: Case,
    targetLevel: RecommendationAssignmentLevel,
    targetId: string,
  ) {
    // Facility cases use facilityId; community cases use responsibleFacilityId.
    const responsibleFacilityId =
      caseRecord.responsibleFacilityId ?? caseRecord.facilityId;

    if (!responsibleFacilityId) {
      throw new BadRequestException(
        'The case does not have a responsible facility for organisation-level assignment.',
      );
    }

    const responsibleFacility = await manager.getRepository(Facility).findOne({
      where: {
        id: responsibleFacilityId,
        isActive: true,
      },
      relations: {
        subCounty: {
          county: true,
        },
      },
    });

    if (
      !responsibleFacility ||
      !responsibleFacility.subCounty ||
      !responsibleFacility.subCounty.county
    ) {
      throw new BadRequestException(
        'The case responsible facility, subcounty, or county does not exist or is inactive.',
      );
    }

    switch (targetLevel) {
      case RecommendationAssignmentLevel.COUNTY:
        if (targetId !== responsibleFacility.subCounty.countyId) {
          throw new BadRequestException(
            'The selected county must be the county containing the case responsible facility.',
          );
        }
        break;

      case RecommendationAssignmentLevel.SUB_COUNTY:
        if (targetId !== responsibleFacility.subCountyId) {
          throw new BadRequestException(
            'The selected subcounty must contain the case responsible facility.',
          );
        }
        break;

      case RecommendationAssignmentLevel.FACILITY:
        if (targetId !== responsibleFacility.id) {
          throw new BadRequestException(
            'The selected facility must be the case responsible facility.',
          );
        }
        break;

      case RecommendationAssignmentLevel.COMMUNITY: {
        if (
          !caseRecord.communityUnitId ||
          targetId !== caseRecord.communityUnitId
        ) {
          throw new BadRequestException(
            'A community-level recommendation must be assigned to the community unit that reported the case.',
          );
        }

        const communityUnit = await manager
          .getRepository(CommunityUnit)
          .findOne({
            where: {
              id: targetId,
              isActive: true,
            },
            relations: {
              facility: true,
            },
          });

        if (
          !communityUnit ||
          !communityUnit.facility ||
          !communityUnit.facility.isActive ||
          communityUnit.facilityId !== responsibleFacility.id
        ) {
          throw new BadRequestException(
            'The selected community unit must be active and belong to the case responsible facility.',
          );
        }
        break;
      }
    }
  }

  private async validateResponsiblePerson(
    manager: EntityManager,
    userId: string,
    targetLevel: RecommendationAssignmentLevel,
    targetId: string,
  ) {
    const levelMap = {
      [RecommendationAssignmentLevel.COUNTY]: OrganizationLevel.COUNTY,
      [RecommendationAssignmentLevel.SUB_COUNTY]: OrganizationLevel.SUB_COUNTY,
      [RecommendationAssignmentLevel.FACILITY]: OrganizationLevel.FACILITY,
      [RecommendationAssignmentLevel.COMMUNITY]: OrganizationLevel.COMMUNITY,
    };

    const targetColumnMap = {
      [RecommendationAssignmentLevel.COUNTY]: 'countyId',
      [RecommendationAssignmentLevel.SUB_COUNTY]: 'subCountyId',
      [RecommendationAssignmentLevel.FACILITY]: 'facilityId',
      [RecommendationAssignmentLevel.COMMUNITY]: 'communityUnitId',
    };

    const targetColumn = targetColumnMap[targetLevel];
    const now = new Date();

    const matchingAssignment = await manager
      .getRepository(UserOrganizationAssignment)
      .createQueryBuilder('assignment')
      .where('assignment.userId = :userId', { userId })
      .andWhere('assignment.level = :level', {
        level: levelMap[targetLevel],
      })
      .andWhere(`assignment.${targetColumn} = :targetId`, { targetId })
      .andWhere('assignment.endDate IS NULL')
      .andWhere('assignment.startDate <= :now', { now })
      .getOne();

    if (!matchingAssignment) {
      throw new BadRequestException(
        'The responsible person must have an active organisation assignment at the exact selected target.',
      );
    }
  }

  private getNairobiDate(): string {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Nairobi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());

    const values = Object.fromEntries(
      parts.map((part) => [part.type, part.value]),
    );

    return `${values.year}-${values.month}-${values.day}`;
  }

  private validateDueDate(
    classification: RecommendationClassification,
    assignmentDate: string,
    dueDate: string,
  ) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      throw new BadRequestException('Due date must use YYYY-MM-DD format.');
    }

    const parsedDueDate = new Date(`${dueDate}T00:00:00.000Z`);

    if (
      Number.isNaN(parsedDueDate.getTime()) ||
      parsedDueDate.toISOString().slice(0, 10) !== dueDate
    ) {
      throw new BadRequestException('Due date is not a valid calendar date.');
    }

    const maximumMonths = {
      [RecommendationClassification.IMMEDIATE]: 1,
      [RecommendationClassification.INTERMEDIATE]: 3,
      [RecommendationClassification.LONG_TERM]: 6,
    }[classification];

    const maximumDueDate = this.addCalendarMonths(
      assignmentDate,
      maximumMonths,
    );

    const absoluteMaximumDueDate = this.addCalendarMonths(assignmentDate, 6);

    if (dueDate > absoluteMaximumDueDate) {
      throw new BadRequestException(
        `Due date cannot exceed six months from the initial assignment date (${absoluteMaximumDueDate}).`,
      );
    }

    if (dueDate < assignmentDate) {
      throw new BadRequestException(
        'Due date cannot be in the past. Select today or a future date.',
      );
    }

    if (dueDate > maximumDueDate) {
      throw new BadRequestException(
        `The due date for ${classification} recommendations cannot exceed ${maximumDueDate}.`,
      );
    }
  }

  private addCalendarMonths(date: string, months: number): string {
    const [year, month, day] = date.split('-').map(Number);

    const monthIndex = month - 1 + months;
    const targetYear = year + Math.floor(monthIndex / 12);
    const targetMonth = (monthIndex % 12) + 1;

    const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();

    const targetDay = Math.min(day, lastDay);

    return [
      targetYear,
      String(targetMonth).padStart(2, '0'),
      String(targetDay).padStart(2, '0'),
    ].join('-');
  }

  private loadAssignmentForNotification(assignmentId: string) {
    return this.assignmentRepository.findOne({
      where: { id: assignmentId },
      relations: { recommendation: { case: true }, responsibleUser: true },
    });
  }

  private async notifyAssignmentCreated(assignmentId: string): Promise<void> {
    try {
      const assignment = await this.loadAssignmentForNotification(assignmentId);
      if (!assignment) return;

      await this.notifications.notify({
        recipientUserId: assignment.responsibleUserId,
        event: NotificationEvent.ASSIGNMENT_CREATED,
        title: 'New MPDSR recommendation assigned to you',
        message: [
          `Dear ${assignment.responsibleUser?.firstName ?? ''},`,
          '',
          'A recommendation from an MPDSR case has been assigned to you.',
          '',
          `Case number: ${assignment.recommendation.case.caseNumber}`,
          `Recommendation: ${assignment.recommendation.recommendation}`,
          `Implementation deadline: ${assignment.dueDate}`,
          '',
          ...(assignment.status ===
          RecommendationAssignmentStatus.PENDING_ACCEPTANCE
            ? [
                'Please review this assignment and accept or decline it.',
                'If you decline, you must provide a reason.',
              ]
            : [
                'This assignment is active. Please proceed with implementation.',
              ]),
        ].join('\n'),
        resourceType: NotificationResourceType.ASSIGNMENT,
        resourceId: assignment.id,
        actionPath: NotificationLinks.assignment(assignment.id),
        dedupeKey: assignment.id,
      });
    } catch (error) {
      this.logger.error(
        `Could not notify creation of assignment ${assignmentId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async notifyAssignmentAccepted(assignmentId: string): Promise<void> {
    try {
      const assignment = await this.loadAssignmentForNotification(assignmentId);
      if (!assignment) return;

      const assignee = assignment.responsibleUser
        ? `${assignment.responsibleUser.firstName} ${assignment.responsibleUser.lastName}`
        : 'The assigned responsible person';

      await this.notifications.notify({
        recipientUserId: assignment.assignedBy,
        event: NotificationEvent.ASSIGNMENT_ACCEPTED,
        title: 'MPDSR recommendation assignment accepted',
        message: [
          'A responsible person has accepted an MPDSR recommendation assignment.',
          '',
          `Case number: ${assignment.recommendation.case.caseNumber}`,
          `Recommendation: ${assignment.recommendation.recommendation}`,
          `Accepted by: ${assignee}`,
          `Implementation deadline: ${assignment.dueDate}`,
        ].join('\n'),
        resourceType: NotificationResourceType.ASSIGNMENT,
        resourceId: assignment.id,
        actionPath: NotificationLinks.assignment(assignment.id),
        dedupeKey: assignment.id,
      });
    } catch (error) {
      this.logger.error(
        `Could not notify acceptance of assignment ${assignmentId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async notifyAssignmentDeclined(assignmentId: string): Promise<void> {
    try {
      const assignment = await this.loadAssignmentForNotification(assignmentId);
      if (!assignment) return;

      const caseRecord = assignment.recommendation.case;
      const facilityId =
        caseRecord.responsibleFacilityId ??
        caseRecord.facilityId ??
        assignment.facilityId;
      if (!facilityId) return;

      const chairs = await this.recipients.findFacilityRoleHolders(facilityId, [
        'FACILITY_CHAIR',
      ]);

      const assignee = assignment.responsibleUser
        ? `${assignment.responsibleUser.firstName} ${assignment.responsibleUser.lastName}`
        : 'Unspecified assignee';

      for (const chairUserId of this.recipients.uniqueUserIds(chairs)) {
        await this.notifications.notify({
          recipientUserId: chairUserId,
          event: NotificationEvent.ASSIGNMENT_DECLINED,
          title: 'MPDSR recommendation assignment declined',
          message: [
            'A responsible person has declined an MPDSR recommendation assignment.',
            '',
            `Case number: ${caseRecord.caseNumber}`,
            `Recommendation: ${assignment.recommendation.recommendation}`,
            `Previously assigned to: ${assignee}`,
            `Reason: ${assignment.declineReason ?? 'Not provided'}`,
            '',
            'Please review the reason and arrange reassignment.',
          ].join('\n'),
          resourceType: NotificationResourceType.ASSIGNMENT,
          resourceId: assignment.id,
          actionPath: NotificationLinks.assignment(assignment.id),
          dedupeKey: assignment.id,
        });
      }
    } catch (error) {
      this.logger.error(
        `Could not notify decline of assignment ${assignmentId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async notifyAssignmentMoved(
    assignmentId: string,
    fromLevel: RecommendationAssignmentLevel,
  ): Promise<void> {
    try {
      const assignment = await this.loadAssignmentForNotification(assignmentId);
      if (!assignment) return;

      const caseRecord = assignment.recommendation.case;
      const facilityId =
        caseRecord.responsibleFacilityId ?? caseRecord.facilityId;
      if (!facilityId) return;

      const chairs = await this.recipients.findFacilityRoleHolders(facilityId, [
        'FACILITY_CHAIR',
      ]);

      const direction =
        LEVEL_RANK[assignment.targetLevel] > LEVEL_RANK[fromLevel]
          ? 'escalated'
          : LEVEL_RANK[assignment.targetLevel] < LEVEL_RANK[fromLevel]
            ? 'de-escalated'
            : 'handed over';

      const assignee = assignment.responsibleUser
        ? `${assignment.responsibleUser.firstName} ${assignment.responsibleUser.lastName}`
        : 'Unspecified assignee';

      for (const chairUserId of this.recipients.uniqueUserIds(chairs)) {
        await this.notifications.notify({
          recipientUserId: chairUserId,
          event: NotificationEvent.ASSIGNMENT_MOVED,
          title: `MPDSR recommendation ${direction}`,
          message: [
            `A responsible person has ${direction} an MPDSR recommendation.`,
            '',
            `Case number: ${caseRecord.caseNumber}`,
            `Recommendation: ${assignment.recommendation.recommendation}`,
            `From level: ${fromLevel}`,
            `To level: ${assignment.targetLevel}`,
            `Now assigned to: ${assignee}`,
            `Reason: ${assignment.reassignmentReason ?? 'Not provided'}`,
          ].join('\n'),
          resourceType: NotificationResourceType.ASSIGNMENT,
          resourceId: assignment.id,
          actionPath: NotificationLinks.assignment(assignment.id),
          dedupeKey: assignment.id,
        });
      }
    } catch (error) {
      this.logger.error(
        `Could not notify the move of assignment ${assignmentId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
