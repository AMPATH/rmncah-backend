import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  LessThan,
  LessThanOrEqual,
  Repository,
  type EntityManager,
} from 'typeorm';

import { AccountStatus } from '../../shared/users/enum/users.enum.js';
import { OrganizationLevel } from '../../shared/user-organization-assignments/enum/organization-level.enum.js';
import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';

import { NotificationRecipientsService } from '../notifications/notification-recipients.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { NotificationLinks } from '../notifications/notification-links.js';
import {
  NotificationEvent,
  NotificationResourceType,
} from '../notifications/enums/notification.enum.js';

import { RecommendationCompletionSubmission } from '../recommendation-activities/entities/recommendation-completion-submission.entity.js';
import { CaseRecommendationAssignment } from '../recommendation-assignments/entities/case-recommendation-assignment.entity.js';
import { RecommendationAssignmentStatus } from '../recommendation-assignments/enums/recommendation-assignment.enum.js';

import { RecommendationEscalation } from './entities/recommendation-escalation.entity.js';
import { AssignedEscalationResponseDto } from './dto/responses/assigned-escalation-response.dto.js';
import { UnassignedEscalationResponseDto } from './dto/responses/unassigned-escalation-response.dto.js';
import {
  RecommendationEscalationStatus,
  RecommendationEscalationType,
} from './enums/recommendation-escalation.enum.js';

const COORDINATOR_ROLE = 'PCN_COORDINATOR';

@Injectable()
export class RecommendationEscalationsService {
  private readonly logger = new Logger(RecommendationEscalationsService.name);

  constructor(
    @InjectRepository(CaseRecommendationAssignment)
    private readonly assignmentRepository: Repository<CaseRecommendationAssignment>,

    @InjectRepository(RecommendationEscalation)
    private readonly escalationRepository: Repository<RecommendationEscalation>,

    @InjectRepository(RecommendationCompletionSubmission)
    private readonly completionSubmissionRepository: Repository<RecommendationCompletionSubmission>,

    @InjectRepository(UserRoleAssignment)
    private readonly userRoleAssignmentRepository: Repository<UserRoleAssignment>,

    private readonly recipients: NotificationRecipientsService,
    private readonly notifications: NotificationsService,
  ) {}


  // COMPLETION SUBMISSION NOTIFICATIONS

  async notifyCompletionSubmitted(submissionId: string): Promise<void> {
    try {
      const submission = await this.completionSubmissionRepository.findOne({
        where: { id: submissionId },
        relations: { assignment: { recommendation: { case: true } } },
      });

      if (!submission) {
        this.logger.warn(
          `Completion submission ${submissionId} was not found for notification.`,
        );
        return;
      }

      const assignment = submission.assignment;
      const facilityId = this.getResponsibleFacilityId(assignment);

      if (!facilityId) {
        this.logger.warn(
          `No responsible facility found for completion submission ${submissionId}.`,
        );
        return;
      }

      const chairs = await this.recipients.findFacilityRoleHolders(
        facilityId,
        ['FACILITY_CHAIR'],
      );

      const recipientIds = this.recipients.uniqueUserIds(chairs);

      for (const recipientUserId of recipientIds) {
        await this.notifications.notify({
          recipientUserId,
          event: NotificationEvent.COMPLETION_SUBMITTED,
          title: 'MPDSR recommendation completion submitted',
          message: [
            'A responsible person has submitted implementation completion evidence for review.',
            '',
            `Case number: ${assignment.recommendation.case.caseNumber}`,
            `Recommendation: ${assignment.recommendation.recommendation}`,
            '',
            'Please review the completion summary and supporting evidence.',
          ].join('\n'),
          resourceType: NotificationResourceType.COMPLETION_SUBMISSION,
          resourceId: submission.id,
          actionPath: NotificationLinks.assignment(assignment.id),
          dedupeKey: submission.id,
        });
      }
    } catch (error) {
      this.logger.error(
        `Could not notify Facility Chairs about completion submission ${submissionId}.`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  async notifyCompletionReturned(submissionId: string): Promise<void> {
    await this.notifyCompletionSubmitter(
      submissionId,
      NotificationEvent.COMPLETION_RETURNED,
      'MPDSR completion submission returned',
      'Your completion submission has been returned by the Facility MPDSR Chair. Please review the remarks, address the requested changes, and resubmit.',
    );
  }

  async notifyCompletionVerified(submissionId: string): Promise<void> {
    await this.notifyCompletionSubmitter(
      submissionId,
      NotificationEvent.COMPLETION_VERIFIED,
      'MPDSR recommendation completion verified',
      'Your completion submission has been verified by the Facility MPDSR Chair. The recommendation assignment has been marked as completed.',
    );
  }

  private async notifyCompletionSubmitter(
    submissionId: string,
    event: NotificationEvent,
    title: string,
    message: string,
  ): Promise<void> {
    try {
      const submission = await this.completionSubmissionRepository.findOne({
        where: { id: submissionId },
        relations: { assignment: true },
      });

      if (!submission) {
        this.logger.warn(
          `Completion submission ${submissionId} was not found for notification.`,
        );
        return;
      }

      await this.notifications.notify({
        recipientUserId: submission.submittedBy,
        event,
        title,
        message,
        resourceType: NotificationResourceType.COMPLETION_SUBMISSION,
        resourceId: submission.id,
        actionPath: NotificationLinks.assignment(submission.assignmentId),
        dedupeKey: submission.id,
      });
    } catch (error) {
      this.logger.error(
        `Could not send ${event} notification for completion submission ${submissionId}.`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // SCHEDULED STAGES (invoked only by RecommendationEscalationSchedulerService)

  async processPendingAcceptanceAssignments(now: Date): Promise<void> {
    const reminderCutoff = new Date(now.getTime() - 48 * 60 * 60 * 1000);

    const assignments = await this.assignmentRepository.find({
      where: {
        status: RecommendationAssignmentStatus.PENDING_ACCEPTANCE,
        createdAt: LessThanOrEqual(reminderCutoff),
      },
      relations: { recommendation: { case: true }, responsibleUser: true },
    });

    for (const assignment of assignments) {
      try {
        const ageInHours =
          (now.getTime() - assignment.createdAt.getTime()) / (60 * 60 * 1000);

        await this.sendAcceptanceReminder(assignment);

        if (ageInHours >= 72) {
          await this.escalateUnaccepted(assignment, now);
        }
      } catch (error) {
        this.logger.error(
          `Failed to process pending assignment ${assignment.id}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  async processOverdueAssignments(now: Date): Promise<void> {
    const today = this.getNairobiDate(now);

    const assignments = await this.assignmentRepository.find({
      where: {
        status: RecommendationAssignmentStatus.ACTIVE,
        dueDate: LessThan(today),
      },
      relations: { recommendation: { case: true }, responsibleUser: true },
    });

    for (const assignment of assignments) {
      try {
        await this.escalateOverdue(assignment, now);
      } catch (error) {
        this.logger.error(
          `Failed to process overdue assignment ${assignment.id}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  async processDeclinedAssignments(now: Date): Promise<void> {
    const cutoff = new Date(now.getTime() - 72 * 60 * 60 * 1000);

    const assignments = await this.assignmentRepository.find({
      where: {
        status: RecommendationAssignmentStatus.DECLINED,
        declinedAt: LessThanOrEqual(cutoff),
      },
      relations: { recommendation: { case: true }, responsibleUser: true },
    });

    for (const assignment of assignments) {
      try {
        await this.escalateDeclined(assignment, now);
      } catch (error) {
        this.logger.error(
          `Failed to process declined assignment ${assignment.id}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  // ESCALATION STEPS

  private async sendAcceptanceReminder(
    assignment: CaseRecommendationAssignment,
  ): Promise<void> {
    await this.notifications.notify({
      recipientUserId: assignment.responsibleUserId,
      event: NotificationEvent.ACCEPTANCE_REMINDER,
      title: 'Reminder: MPDSR recommendation awaiting acceptance',
      message: [
        `Dear ${assignment.responsibleUser?.firstName ?? ''},`,
        '',
        'You have an MPDSR recommendation assignment awaiting your acceptance.',
        '',
        `Case number: ${assignment.recommendation.case.caseNumber}`,
        `Recommendation: ${assignment.recommendation.recommendation}`,
        `Implementation deadline: ${assignment.dueDate}`,
        '',
        'Please accept or decline this assignment.',
      ].join('\n'),
      resourceType: NotificationResourceType.ASSIGNMENT,
      resourceId: assignment.id,
      actionPath: NotificationLinks.assignment(assignment.id),
      dedupeKey: assignment.id,
    });
  }

  private async escalateUnaccepted(
    assignment: CaseRecommendationAssignment,
    now: Date,
  ): Promise<void> {
    const escalation = await this.openEscalation(
      assignment,
      RecommendationEscalationType.UNACCEPTED,
      now,
    );
    if (!escalation) return;

    await this.notifications.notify({
      recipientUserId: assignment.responsibleUserId,
      event: NotificationEvent.ACCEPTANCE_OVERDUE,
      title: 'MPDSR assignment acceptance deadline missed',
      message: [
        `Dear ${assignment.responsibleUser?.firstName ?? ''},`,
        '',
        'Your MPDSR recommendation assignment has passed its 72-hour acceptance deadline.',
        '',
        `Case number: ${assignment.recommendation.case.caseNumber}`,
        `Recommendation: ${assignment.recommendation.recommendation}`,
        '',
        'Please respond to the assignment.',
      ].join('\n'),
      resourceType: NotificationResourceType.ASSIGNMENT,
      resourceId: assignment.id,
      actionPath: NotificationLinks.assignment(assignment.id),
      dedupeKey: escalation.id,
    });

    await this.notifyCoordinator(
      escalation,
      NotificationEvent.UNACCEPTED_ESCALATED,
      'MPDSR recommendation assignment requires attention',
      [
        'An MPDSR recommendation assignment has not been accepted within 72 hours.',
        '',
        `Case number: ${assignment.recommendation.case.caseNumber}`,
        `Recommendation: ${assignment.recommendation.recommendation}`,
        `Assigned to: ${this.displayName(assignment.responsibleUser)}`,
        '',
        'Please review the escalation and take the appropriate action.',
      ],
    );
  }

  private async escalateOverdue(
    assignment: CaseRecommendationAssignment,
    now: Date,
  ): Promise<void> {
    const escalation = await this.openEscalation(
      assignment,
      RecommendationEscalationType.OVERDUE,
      now,
    );
    if (!escalation) return;

    await this.notifications.notify({
      recipientUserId: assignment.responsibleUserId,
      event: NotificationEvent.IMPLEMENTATION_OVERDUE,
      title: 'MPDSR recommendation implementation is overdue',
      message: [
        `Dear ${assignment.responsibleUser?.firstName ?? ''},`,
        '',
        'Your MPDSR recommendation assignment has passed its implementation deadline.',
        '',
        `Case number: ${assignment.recommendation.case.caseNumber}`,
        `Recommendation: ${assignment.recommendation.recommendation}`,
        `Implementation deadline: ${assignment.dueDate}`,
        '',
        'Please update the implementation progress.',
      ].join('\n'),
      resourceType: NotificationResourceType.ASSIGNMENT,
      resourceId: assignment.id,
      actionPath: NotificationLinks.assignment(assignment.id),
      dedupeKey: escalation.id,
    });

    await this.notifyCoordinator(
      escalation,
      NotificationEvent.IMPLEMENTATION_OVERDUE,
      'MPDSR recommendation implementation overdue',
      [
        'An MPDSR recommendation has passed its implementation deadline.',
        '',
        `Case number: ${assignment.recommendation.case.caseNumber}`,
        `Recommendation: ${assignment.recommendation.recommendation}`,
        `Responsible person: ${this.displayName(assignment.responsibleUser)}`,
        `Implementation deadline: ${assignment.dueDate}`,
        '',
        'Please review the overdue assignment.',
      ],
    );
  }

  private async escalateDeclined(
    assignment: CaseRecommendationAssignment,
    now: Date,
  ): Promise<void> {
    const escalation = await this.openEscalation(
      assignment,
      RecommendationEscalationType.DECLINED,
      now,
    );
    if (!escalation) return;

    await this.notifyCoordinator(
      escalation,
      NotificationEvent.DECLINED_ASSIGNMENT_ESCALATED,
      'MPDSR declined assignment requires coordinator attention',
      [
        'A declined MPDSR recommendation assignment has remained unresolved for 72 hours.',
        '',
        `Case number: ${assignment.recommendation.case.caseNumber}`,
        `Recommendation: ${assignment.recommendation.recommendation}`,
        `Previously assigned to: ${this.displayName(assignment.responsibleUser)}`,
        `Reason for decline: ${assignment.declineReason ?? 'Not provided'}`,
        '',
        'Please follow up and assist with reassignment.',
      ],
    );
  }

  /** Finds or creates the escalation. Returns null if already resolved. */
  private async openEscalation(
    assignment: CaseRecommendationAssignment,
    type: RecommendationEscalationType,
    now: Date,
  ): Promise<RecommendationEscalation | null> {
    const coordinators = await this.recipients.findActiveRoleHolders(
      [COORDINATOR_ROLE],
      now,
    );

    return this.createEscalationIfMissing(
      assignment.id,
      type,
      now,
      coordinators,
    );
  }

  private async notifyCoordinator(
    escalation: RecommendationEscalation,
    event: NotificationEvent,
    title: string,
    lines: string[],
    dedupeKey: string = escalation.id,
  ): Promise<void> {
    if (!escalation.assignedCoordinatorUserId) return;

    await this.notifications.notify({
      recipientUserId: escalation.assignedCoordinatorUserId,
      event,
      title,
      message: lines.join('\n'),
      resourceType: NotificationResourceType.ESCALATION,
      resourceId: escalation.id,
      actionPath: NotificationLinks.escalations(),
      dedupeKey,
    });
  }

  private async createEscalationIfMissing(
    assignmentId: string,
    type: RecommendationEscalationType,
    now: Date,
    coordinators: UserRoleAssignment[],
  ): Promise<RecommendationEscalation | null> {
    const existing = await this.escalationRepository.findOne({
      where: { assignmentId, type },
    });

    if (existing) {
      if (existing.status !== RecommendationEscalationStatus.OPEN) return null;
      return this.reconcileCoordinator(existing, coordinators);
    }

    const coordinator = coordinators[0] ?? null;

    const escalation = this.escalationRepository.create({
      assignmentId,
      type,
      status: RecommendationEscalationStatus.OPEN,
      escalatedAt: now,
      assignedCoordinatorUserId: coordinator?.userId ?? null,
      coordinatorRoleAssignmentId: coordinator?.id ?? null,
    });

    try {
      return await this.escalationRepository.save(escalation);
    } catch (error) {
      // Another scheduler instance may have inserted the unique record.
      const concurrent = await this.escalationRepository.findOne({
        where: { assignmentId, type },
      });

      if (concurrent?.status === RecommendationEscalationStatus.OPEN) {
        return this.reconcileCoordinator(concurrent, coordinators);
      }
      if (concurrent) return null;
      throw error;
    }
  }

  private async reconcileCoordinator(
    escalation: RecommendationEscalation,
    _coordinators: UserRoleAssignment[],
  ): Promise<RecommendationEscalation> {
    const result = await this.escalationRepository.manager.transaction(
      async (manager) => {
        const current = await manager
          .getRepository(RecommendationEscalation)
          .createQueryBuilder('escalation')
          .setLock('pessimistic_write')
          .where('escalation.id = :id', { id: escalation.id })
          .getOne();

        if (!current || current.status !== RecommendationEscalationStatus.OPEN) {
          return {
            escalation: current ?? escalation,
            previousRoleAssignmentId: null as string | null,
            changed: false,
          };
        }

        // Re-query under the lock so stale scheduler data cannot
        // overwrite a coordinator's successful claim.
        const now = new Date();
        const activeCoordinators = await manager
          .getRepository(UserRoleAssignment)
          .createQueryBuilder('userRoleAssignment')
          .innerJoin('userRoleAssignment.user', 'user')
          .innerJoin('userRoleAssignment.role', 'role')
          .where('userRoleAssignment.organizationAssignmentId IS NULL')
          .andWhere('role.code = :roleCode', { roleCode: COORDINATOR_ROLE })
          .andWhere('role.isActive = :roleActive', { roleActive: true })
          .andWhere('user.status = :activeStatus', {
            activeStatus: AccountStatus.ACTIVE,
          })
          .andWhere('user.deletedAt IS NULL')
          .andWhere('userRoleAssignment.revokedAt IS NULL')
          .andWhere(
            '(userRoleAssignment.expiresAt IS NULL OR userRoleAssignment.expiresAt > :now)',
            { now },
          )
          .orderBy('userRoleAssignment.assignedAt', 'ASC')
          .getMany();

        const coordinator =
          activeCoordinators.find(
            (candidate) => candidate.id === current.coordinatorRoleAssignmentId,
          ) ??
          activeCoordinators[0] ??
          null;

        const nextUserId = coordinator?.userId ?? null;
        const nextRoleAssignmentId = coordinator?.id ?? null;

        if (
          current.assignedCoordinatorUserId === nextUserId &&
          current.coordinatorRoleAssignmentId === nextRoleAssignmentId
        ) {
          return {
            escalation: current,
            previousRoleAssignmentId: null as string | null,
            changed: false,
          };
        }

        const previousRoleAssignmentId = current.coordinatorRoleAssignmentId;
        current.assignedCoordinatorUserId = nextUserId;
        current.coordinatorRoleAssignmentId = nextRoleAssignmentId;

        return {
          escalation: await manager
            .getRepository(RecommendationEscalation)
            .save(current),
          previousRoleAssignmentId,
          changed: true,
        };
      },
    );

    if (
      result.changed &&
      result.escalation.coordinatorRoleAssignmentId &&
      result.escalation.coordinatorRoleAssignmentId !==
        result.previousRoleAssignmentId
    ) {
      await this.notifyCoordinatorReassigned(
        result.escalation,
        result.escalation.coordinatorRoleAssignmentId,
      );
    }

    return result.escalation;
  }

  private async notifyCoordinatorReassigned(
    escalation: RecommendationEscalation,
    roleAssignmentId: string,
  ): Promise<void> {
    try {
      const assignment = await this.assignmentRepository.findOne({
        where: { id: escalation.assignmentId },
        relations: { recommendation: { case: true }, responsibleUser: true },
      });
      if (!assignment) return;

      await this.notifyCoordinator(
        escalation,
        NotificationEvent.ESCALATION_REASSIGNED,
        'MPDSR recommendation escalation assigned to you',
        [
          'An open MPDSR recommendation escalation has been assigned to you.',
          '',
          `Escalation type: ${escalation.type}`,
          `Case number: ${assignment.recommendation.case.caseNumber}`,
          `Recommendation: ${assignment.recommendation.recommendation}`,
          `Responsible person: ${this.displayName(assignment.responsibleUser)}`,
          `Implementation deadline: ${assignment.dueDate}`,
          '',
          'Please review and follow up on this escalation.',
        ],
        `${escalation.id}:${roleAssignmentId}`,
      );
    } catch (error) {
      this.logger.error(
        `Could not notify coordinator reassignment for escalation ${escalation.id}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // RESOLUTION (called by Assignments / Activities inside their transactions)

  async resolveAllOpenForAssignment(
    manager: EntityManager,
    assignmentId: string,
    resolvedBy: string,
    reason: string,
  ): Promise<void> {
    await manager
      .getRepository(RecommendationEscalation)
      .createQueryBuilder()
      .update(RecommendationEscalation)
      .set({
        status: RecommendationEscalationStatus.RESOLVED,
        resolvedAt: new Date(),
        resolvedBy,
        resolutionReason: reason,
      })
      .where('assignmentId = :assignmentId', { assignmentId })
      .andWhere('status = :status', {
        status: RecommendationEscalationStatus.OPEN,
      })
      .execute();
  }

  async resolveDeclinedForAssignment(
    manager: EntityManager,
    assignmentId: string,
    resolvedBy: string,
    reason: string,
  ): Promise<void> {
    await this.resolveEscalation(
      manager,
      assignmentId,
      RecommendationEscalationType.DECLINED,
      resolvedBy,
      reason,
    );
  }

  async resolveOverdueForAssignment(
    manager: EntityManager,
    assignmentId: string,
    resolvedBy: string,
    reason: string,
  ): Promise<void> {
    await this.resolveEscalation(
      manager,
      assignmentId,
      RecommendationEscalationType.OVERDUE,
      resolvedBy,
      reason,
    );
  }

  async resolveUnacceptedForAssignment(
    manager: EntityManager,
    assignmentId: string,
    resolvedBy: string,
    reason: string,
  ): Promise<void> {
    await this.resolveEscalation(
      manager,
      assignmentId,
      RecommendationEscalationType.UNACCEPTED,
      resolvedBy,
      reason,
    );
  }

  private async resolveEscalation(
    manager: EntityManager,
    assignmentId: string,
    type: RecommendationEscalationType,
    resolvedBy: string,
    reason: string,
  ): Promise<void> {
    const repository = manager.getRepository(RecommendationEscalation);

    const escalation = await repository.findOne({
      where: {
        assignmentId,
        type,
        status: RecommendationEscalationStatus.OPEN,
      },
      lock: { mode: 'pessimistic_write' },
    });

    if (!escalation) return;

    escalation.status = RecommendationEscalationStatus.RESOLVED;
    escalation.resolvedAt = new Date();
    escalation.resolvedBy = resolvedBy;
    escalation.resolutionReason = reason;

    await repository.save(escalation);
  }

  // REASSIGNMENT AUTHORISATION

  async assertCanReassignAssignment(
    manager: EntityManager,
    assignmentId: string,
    userId: string,
    organizationAssignmentId: string | null,
    facilityId: string | null,
  ): Promise<void> {
    const now = new Date();
    const roleAssignmentRepository = manager.getRepository(UserRoleAssignment);

    // Facility Chairs retain authority only within their active facility scope.
    if (organizationAssignmentId && facilityId) {
      const chairAssignment = await roleAssignmentRepository
        .createQueryBuilder('ura')
        .innerJoin('ura.role', 'role')
        .innerJoin('ura.user', 'user')
        .innerJoin('ura.organizationAssignment', 'org')
        .where('ura.userId = :userId', { userId })
        .andWhere('ura.organizationAssignmentId = :organizationAssignmentId', {
          organizationAssignmentId,
        })
        .andWhere('role.code = :roleCode', { roleCode: 'FACILITY_CHAIR' })
        .andWhere('role.isActive = :roleActive', { roleActive: true })
        .andWhere('user.status = :activeStatus', {
          activeStatus: AccountStatus.ACTIVE,
        })
        .andWhere('user.deletedAt IS NULL')
        .andWhere('ura.revokedAt IS NULL')
        .andWhere('(ura.expiresAt IS NULL OR ura.expiresAt > :now)', { now })
        .andWhere('org.userId = :userId', { userId })
        .andWhere('org.level = :level', { level: OrganizationLevel.FACILITY })
        .andWhere('org.facilityId = :facilityId', { facilityId })
        .andWhere('org.endDate IS NULL')
        .andWhere('org.startDate <= :now', { now })
        .getOne();

      if (chairAssignment) return;
    }

    // PCN Coordinators have no organization scope. Their authority is
    // limited to an open escalation assigned to their exact role assignment.
    const coordinatorAssignments = await roleAssignmentRepository
      .createQueryBuilder('ura')
      .innerJoin('ura.role', 'role')
      .innerJoin('ura.user', 'user')
      .where('ura.userId = :userId', { userId })
      .andWhere('ura.organizationAssignmentId IS NULL')
      .andWhere('role.code = :roleCode', { roleCode: COORDINATOR_ROLE })
      .andWhere('role.isActive = :roleActive', { roleActive: true })
      .andWhere('user.status = :activeStatus', {
        activeStatus: AccountStatus.ACTIVE,
      })
      .andWhere('user.deletedAt IS NULL')
      .andWhere('ura.revokedAt IS NULL')
      .andWhere('(ura.expiresAt IS NULL OR ura.expiresAt > :now)', { now })
      .getMany();

    if (coordinatorAssignments.length > 0) {
      const escalation = await manager
        .getRepository(RecommendationEscalation)
        .createQueryBuilder('escalation')
        .setLock('pessimistic_write')
        .where('escalation.assignmentId = :assignmentId', { assignmentId })
        .andWhere('escalation.status = :status', {
          status: RecommendationEscalationStatus.OPEN,
        })
        .andWhere('escalation.assignedCoordinatorUserId = :userId', { userId })
        .andWhere('escalation.coordinatorRoleAssignmentId IN (:...roleAssignmentIds)', {
          roleAssignmentIds: coordinatorAssignments.map((item) => item.id),
        })
        .getOne();

      if (escalation) return;
    }

    throw new ForbiddenException(
      'Only the Facility MPDSR Chair within their facility scope or the PCN Coordinator assigned to this open escalation can reassign this recommendation.',
    );
  }

  // QUERIES

  async claimEscalation(
    escalationId: string,
    userId: string,
  ): Promise<AssignedEscalationResponseDto> {
    let claimedRoleAssignmentId: string | null = null;

    await this.escalationRepository.manager.transaction(async (manager) => {
      const now = new Date();

      const coordinatorRoleAssignment = await manager
        .getRepository(UserRoleAssignment)
        .createQueryBuilder('userRoleAssignment')
        .innerJoin('userRoleAssignment.user', 'user')
        .innerJoin('userRoleAssignment.role', 'role')
        .where('userRoleAssignment.userId = :userId', { userId })
        .andWhere('userRoleAssignment.organizationAssignmentId IS NULL')
        .andWhere('role.code = :roleCode', { roleCode: COORDINATOR_ROLE })
        .andWhere('role.isActive = :roleActive', { roleActive: true })
        .andWhere('user.status = :activeStatus', {
          activeStatus: AccountStatus.ACTIVE,
        })
        .andWhere('user.deletedAt IS NULL')
        .andWhere('userRoleAssignment.revokedAt IS NULL')
        .andWhere(
          '(userRoleAssignment.expiresAt IS NULL OR userRoleAssignment.expiresAt > :now)',
          { now },
        )
        .orderBy('userRoleAssignment.assignedAt', 'ASC')
        .getOne();

      if (!coordinatorRoleAssignment) {
        throw new ForbiddenException(
          'An active, unscoped PCN Coordinator role assignment is required to claim an escalation.',
        );
      }

      const escalation = await manager
        .getRepository(RecommendationEscalation)
        .createQueryBuilder('escalation')
        .setLock('pessimistic_write')
        .where('escalation.id = :escalationId', { escalationId })
        .getOne();

      if (!escalation) {
        throw new NotFoundException('Recommendation escalation not found.');
      }

      if (escalation.status !== RecommendationEscalationStatus.OPEN) {
        throw new ConflictException('Only open escalations can be claimed.');
      }

      if (
        escalation.assignedCoordinatorUserId !== null ||
        escalation.coordinatorRoleAssignmentId !== null
      ) {
        throw new ConflictException(
          'This recommendation escalation has already been claimed or assigned.',
        );
      }

      escalation.assignedCoordinatorUserId = userId;
      escalation.coordinatorRoleAssignmentId = coordinatorRoleAssignment.id;

      await manager.getRepository(RecommendationEscalation).save(escalation);
      claimedRoleAssignmentId = coordinatorRoleAssignment.id;
    });

    if (claimedRoleAssignmentId) {
      const claimedEscalation = await this.escalationRepository.findOne({
        where: { id: escalationId },
      });

      if (claimedEscalation) {
        await this.notifyCoordinatorReassigned(
          claimedEscalation,
          claimedRoleAssignmentId,
        );
      }
    }

    const assignedEscalations = await this.findMyEscalations(userId);
    const claimedEscalation = assignedEscalations.find(
      (item) => item.id === escalationId,
    );

    if (!claimedEscalation) {
      throw new ConflictException(
        'The escalation was claimed, but is no longer assigned to your active coordinator role.',
      );
    }

    return claimedEscalation;
  }

  async findMyEscalations(
    userId: string,
  ): Promise<AssignedEscalationResponseDto[]> {
    const now = new Date();

    const roleAssignments = await this.userRoleAssignmentRepository
      .createQueryBuilder('userRoleAssignment')
      .innerJoin('userRoleAssignment.user', 'user')
      .innerJoin('userRoleAssignment.role', 'role')
      .where('userRoleAssignment.userId = :userId', { userId })
      .andWhere('userRoleAssignment.organizationAssignmentId IS NULL')
      .andWhere('role.code = :roleCode', { roleCode: COORDINATOR_ROLE })
      .andWhere('role.isActive = :roleActive', { roleActive: true })
      .andWhere('user.status = :activeStatus', {
        activeStatus: AccountStatus.ACTIVE,
      })
      .andWhere('user.deletedAt IS NULL')
      .andWhere('userRoleAssignment.revokedAt IS NULL')
      .andWhere(
        '(userRoleAssignment.expiresAt IS NULL OR userRoleAssignment.expiresAt > :now)',
        { now },
      )
      .getMany();

    if (roleAssignments.length === 0) {
      throw new ForbiddenException(
        'An active, unscoped PCN Coordinator role assignment is required.',
      );
    }

    const escalations = await this.escalationRepository
      .createQueryBuilder('escalation')
      .innerJoinAndSelect('escalation.assignment', 'assignment')
      .innerJoinAndSelect('assignment.recommendation', 'recommendation')
      .innerJoinAndSelect('recommendation.case', 'caseRecord')
      .innerJoinAndSelect('assignment.responsibleUser', 'responsibleUser')
      .where('escalation.status = :status', {
        status: RecommendationEscalationStatus.OPEN,
      })
      .andWhere('escalation.assignedCoordinatorUserId = :userId', { userId })
      .andWhere(
        'escalation.coordinatorRoleAssignmentId IN (:...roleAssignmentIds)',
        { roleAssignmentIds: roleAssignments.map((item) => item.id) },
      )
      .orderBy('escalation.escalatedAt', 'ASC')
      .getMany();

    return escalations.map((escalation) => {
      const assignment = escalation.assignment;
      const recommendation = assignment.recommendation;
      const caseRecord = recommendation.case;
      const responsibleUser = assignment.responsibleUser;

      return {
        id: escalation.id,
        assignmentId: assignment.id,
        type: escalation.type,
        status: escalation.status,
        escalatedAt: escalation.escalatedAt,
        recommendationId: recommendation.id,
        recommendation: recommendation.recommendation,
        caseId: caseRecord.id,
        caseNumber: caseRecord.caseNumber,
        classification: assignment.classification,
        targetLevel: assignment.targetLevel,
        dueDate: assignment.dueDate,
        assignmentStatus: assignment.status,
        responsibleUserId: responsibleUser.id,
        responsibleUserName: `${responsibleUser.firstName} ${responsibleUser.lastName}`,
      };
    });
  }

  async findAvailableEscalations(
    userId: string,
  ): Promise<UnassignedEscalationResponseDto[]> {
    const now = new Date();

    const coordinatorRoleAssignment = await this.userRoleAssignmentRepository
      .createQueryBuilder('userRoleAssignment')
      .innerJoin('userRoleAssignment.user', 'user')
      .innerJoin('userRoleAssignment.role', 'role')
      .where('userRoleAssignment.userId = :userId', { userId })
      .andWhere('userRoleAssignment.organizationAssignmentId IS NULL')
      .andWhere('role.code = :roleCode', { roleCode: COORDINATOR_ROLE })
      .andWhere('role.isActive = :roleActive', { roleActive: true })
      .andWhere('user.status = :activeStatus', {
        activeStatus: AccountStatus.ACTIVE,
      })
      .andWhere('user.deletedAt IS NULL')
      .andWhere('userRoleAssignment.revokedAt IS NULL')
      .andWhere(
        '(userRoleAssignment.expiresAt IS NULL OR userRoleAssignment.expiresAt > :now)',
        { now },
      )
      .getOne();

    if (!coordinatorRoleAssignment) {
      throw new ForbiddenException(
        'An active, unscoped PCN Coordinator role assignment is required to view available escalations.',
      );
    }

    return this.findUnassignedEscalations();
  }

  async findUnassignedEscalations(): Promise<
    UnassignedEscalationResponseDto[]
  > {
    const escalations = await this.escalationRepository
      .createQueryBuilder('escalation')
      .innerJoinAndSelect('escalation.assignment', 'assignment')
      .innerJoinAndSelect('assignment.recommendation', 'recommendation')
      .innerJoinAndSelect('recommendation.case', 'caseRecord')
      .leftJoinAndSelect(
        'caseRecord.responsibleFacility',
        'responsibleFacility',
      )
      .leftJoinAndSelect('caseRecord.facility', 'reportingFacility')
      .leftJoinAndSelect('assignment.facility', 'assignmentFacility')
      .where('escalation.status = :status', {
        status: RecommendationEscalationStatus.OPEN,
      })
      .andWhere('escalation.assignedCoordinatorUserId IS NULL')
      .andWhere('escalation.coordinatorRoleAssignmentId IS NULL')
      .orderBy('escalation.escalatedAt', 'ASC')
      .getMany();

    return escalations.map((escalation) => {
      const assignment = escalation.assignment;
      const caseRecord = assignment.recommendation.case;

      return {
        id: escalation.id,
        assignmentId: assignment.id,
        type: escalation.type,
        status: escalation.status,
        escalatedAt: escalation.escalatedAt,
        targetLevel: assignment.targetLevel,
        dueDate: assignment.dueDate,
        facilityId:
          caseRecord.responsibleFacilityId ??
          caseRecord.facilityId ??
          assignment.facilityId,
        facilityName:
          caseRecord.responsibleFacility?.name ??
          caseRecord.facility?.name ??
          assignment.facility?.name ??
          null,
      };
    });
  }

  // HELPERS

  private getResponsibleFacilityId(
    assignment: CaseRecommendationAssignment,
  ): string | null {
    const caseRecord = assignment.recommendation.case;
    return (
      caseRecord.responsibleFacilityId ??
      caseRecord.facilityId ??
      assignment.facilityId
    );
  }

  private displayName(
    user: { firstName: string; lastName: string } | null | undefined,
  ): string {
    return user ? `${user.firstName} ${user.lastName}` : 'Unspecified assignee';
  }

  private getNairobiDate(date: Date): string {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Nairobi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);

    const get = (type: string) => parts.find((p) => p.type === type)?.value;
    return `${get('year')}-${get('month')}-${get('day')}`;
  }
}
