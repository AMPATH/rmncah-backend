import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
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
import { RecommendationCompletionStatus } from '../recommendation-activities/enums/recommendation-completion-status.enum.js';
import { CaseRecommendationAssignment } from '../recommendation-assignments/entities/case-recommendation-assignment.entity.js';
import { RecommendationAssignmentStatus } from '../recommendation-assignments/enums/recommendation-assignment.enum.js';

import { RecommendationEscalation } from './entities/recommendation-escalation.entity.js';
import { EscalationMatrix } from './escalation-matrix/escalation-matrix.entity.js';
import { AssignedEscalationResponseDto } from './dto/responses/assigned-escalation-response.dto.js';
import { UnassignedEscalationResponseDto } from './dto/responses/unassigned-escalation-response.dto.js';
import {
  RecommendationEscalationStatus,
  RecommendationEscalationType,
} from './enums/recommendation-escalation.enum.js';

import { AuditService } from '../../shared/audit/audit.service.js';
import { AuditAction } from '../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../shared/audit/enums/audit-module.enum.js';

const COORDINATOR_ROLE = 'PCN_COORDINATOR';
const DEFAULT_ACCEPTANCE_DAYS = 3;
const DUE_REMINDER_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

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

    @InjectRepository(EscalationMatrix)
    private readonly matrixRepository: Repository<EscalationMatrix>,

    private readonly recipients: NotificationRecipientsService,
    private readonly notifications: NotificationsService,

    private readonly audit: AuditService,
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

      const chairs = await this.recipients.findFacilityRoleHolders(facilityId, [
        'FACILITY_CHAIR',
      ]);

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

  /**
   * Daily reminder from day 1 until accepted. After the facility's matrix
   * days (default 3) the work moves to the PCN Coordinator.
   */
  async processPendingAcceptanceAssignments(now: Date): Promise<void> {
    const reminderCutoff = new Date(now.getTime() - DAY_MS);

    const assignments = await this.assignmentRepository.find({
      where: {
        status: RecommendationAssignmentStatus.PENDING_ACCEPTANCE,
        createdAt: LessThanOrEqual(reminderCutoff),
      },
      relations: { recommendation: { case: true }, responsibleUser: true },
    });

    for (const assignment of assignments) {
      try {
        const days = await this.acceptanceDaysFor(assignment, now);
        const ageInDays =
          (now.getTime() - assignment.createdAt.getTime()) / DAY_MS;

        if (ageInDays >= days) {
          await this.escalateUnaccepted(assignment, now, days);
        } else {
          await this.sendAcceptanceReminder(assignment, now);
        }
      } catch (error) {
        this.logger.error(
          `Failed to process pending assignment ${assignment.id}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  /** Past the due date: the work moves to the PCN Coordinator. */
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
        // Completion already submitted: leave it for the Chair to verify.
        const pendingCompletion =
          await this.completionSubmissionRepository.findOne({
            where: {
              assignmentId: assignment.id,
              status: RecommendationCompletionStatus.PENDING,
            },
            select: { id: true },
          });

        if (pendingCompletion) continue;

        await this.escalateOverdue(assignment, now);
      } catch (error) {
        this.logger.error(
          `Failed to process overdue assignment ${assignment.id}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  /** Declined and not reassigned within the matrix days. */
  async processDeclinedAssignments(now: Date): Promise<void> {
    const cutoff = new Date(now.getTime() - DAY_MS);

    const assignments = await this.assignmentRepository.find({
      where: {
        status: RecommendationAssignmentStatus.DECLINED,
        declinedAt: LessThanOrEqual(cutoff),
      },
      relations: { recommendation: { case: true }, responsibleUser: true },
    });

    for (const assignment of assignments) {
      try {
        const days = await this.acceptanceDaysFor(assignment, now);
        const ageInDays =
          (now.getTime() -
            (assignment.declinedAt?.getTime() ?? now.getTime())) /
          DAY_MS;

        if (ageInDays >= days) {
          await this.escalateDeclined(assignment, now, days);
        }
      } catch (error) {
        this.logger.error(
          `Failed to process declined assignment ${assignment.id}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  /** Daily reminder once the due date is within 7 days. */
  async processDueDateReminders(now: Date): Promise<void> {
    const today = this.getNairobiDate(now);
    const horizon = this.getNairobiDate(
      new Date(now.getTime() + DUE_REMINDER_DAYS * DAY_MS),
    );

    const assignments = await this.assignmentRepository.find({
      where: {
        status: RecommendationAssignmentStatus.ACTIVE,
        dueDate: Between(today, horizon),
      },
      relations: { recommendation: { case: true }, responsibleUser: true },
    });

    for (const assignment of assignments) {
      try {
        const daysLeft = Math.round(
          (Date.parse(`${assignment.dueDate}T00:00:00Z`) -
            Date.parse(`${today}T00:00:00Z`)) /
            DAY_MS,
        );

        await this.notifications.notify({
          recipientUserId: assignment.responsibleUserId,
          event: NotificationEvent.DUE_DATE_REMINDER,
          title: 'Reminder: MPDSR recommendation due soon',
          message: [
            `Dear ${assignment.responsibleUser?.firstName ?? ''},`,
            '',
            daysLeft === 0
              ? 'Your MPDSR recommendation is due today.'
              : `Your MPDSR recommendation is due in ${daysLeft} day${daysLeft === 1 ? '' : 's'}.`,
            '',
            `Case number: ${assignment.recommendation.case.caseNumber}`,
            `Recommendation: ${assignment.recommendation.recommendation}`,
            `Implementation deadline: ${assignment.dueDate}`,
            '',
            'Please complete it and submit the evidence before the deadline.',
          ].join('\n'),
          resourceType: NotificationResourceType.ASSIGNMENT,
          resourceId: assignment.id,
          actionPath: NotificationLinks.assignment(assignment.id),
          dedupeKey: `${assignment.id}:due:${today}`,
        });
      } catch (error) {
        this.logger.error(
          `Failed to send due date reminder for assignment ${assignment.id}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  /**
   * Keeps open escalations with a working coordinator: when the current
   * one is no longer active, the facility's matrix person takes over.
   */
  async processOpenEscalations(now: Date): Promise<void> {
    const escalations = await this.escalationRepository.find({
      where: { status: RecommendationEscalationStatus.OPEN },
      relations: { assignment: { recommendation: { case: true } } },
    });

    for (const escalation of escalations) {
      try {
        const coordinator = await this.findMatrixCoordinator(
          this.getResponsibleFacilityId(escalation.assignment),
          now,
        );

        await this.reconcileCoordinator(
          escalation,
          coordinator ? [coordinator] : [],
        );
      } catch (error) {
        this.logger.error(
          `Failed to check the coordinator of escalation ${escalation.id}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  // ESCALATION MATRIX

  /** The facility's matrix entry for today, if any. */
  private async findMatrixRow(
    facilityId: string | null,
    now: Date,
  ): Promise<EscalationMatrix | null> {
    if (!facilityId) return null;

    const today = this.getNairobiDate(now);

    return this.matrixRepository
      .createQueryBuilder('matrix')
      .where('matrix.facilityId = :facilityId', { facilityId })
      .andWhere('matrix.activeFrom <= :today', { today })
      .andWhere('(matrix.activeTo IS NULL OR matrix.activeTo >= :today)', {
        today,
      })
      .orderBy('matrix.activeFrom', 'DESC')
      .getOne();
  }

  private async acceptanceDaysFor(
    assignment: CaseRecommendationAssignment,
    now: Date,
  ): Promise<number> {
    const row = await this.findMatrixRow(
      this.getResponsibleFacilityId(assignment),
      now,
    );

    return row?.acceptanceDays ?? DEFAULT_ACCEPTANCE_DAYS;
  }

  /** Active PCN Coordinator role holders, in any organisation scope. */
  private coordinatorRoleQuery(manager: EntityManager, now: Date) {
    return manager
      .getRepository(UserRoleAssignment)
      .createQueryBuilder('userRoleAssignment')
      .innerJoin('userRoleAssignment.user', 'user')
      .innerJoin('userRoleAssignment.role', 'role')
      .where('role.code = :roleCode', { roleCode: COORDINATOR_ROLE })
      .andWhere('role.isActive = :roleActive', { roleActive: true })
      .andWhere('user.status = :activeStatus', {
        activeStatus: AccountStatus.ACTIVE,
      })
      .andWhere('user.deletedAt IS NULL')
      .andWhere('userRoleAssignment.revokedAt IS NULL')
      .andWhere(
        '(userRoleAssignment.expiresAt IS NULL OR userRoleAssignment.expiresAt > :now)',
        { now },
      );
  }

  /** The coordinator role assignment of the facility's matrix person. */
  private async findMatrixCoordinator(
    facilityId: string | null,
    now: Date,
  ): Promise<UserRoleAssignment | null> {
    const row = await this.findMatrixRow(facilityId, now);
    if (!row) return null;

    return this.coordinatorRoleQuery(this.escalationRepository.manager, now)
      .andWhere('userRoleAssignment.userId = :userId', {
        userId: row.escalateToUserId,
      })
      .orderBy('userRoleAssignment.assignedAt', 'ASC')
      .getOne();
  }

  /**
   * Moves the work off the holder. Returns false when the assignment
   * changed meanwhile (accepted, reassigned or completed).
   */
  private async markEscalated(
    escalation: RecommendationEscalation,
    from: RecommendationAssignmentStatus,
  ): Promise<boolean> {
    const result = await this.assignmentRepository.update(
      { id: escalation.assignmentId, status: from },
      { status: RecommendationAssignmentStatus.ESCALATED },
    );

    if ((result.affected ?? 0) > 0) {
      await this.audit.recordSafe({
        module: AuditModule.MPDSR,
        action: AuditAction.ESCALATED,
        actorUserId: null,
        entityType: 'RECOMMENDATION_ASSIGNMENT',
        entityId: escalation.assignmentId,
        description: 'MPDSR recommendation assignment auto-escalated to PCN Coordinator',
        beforeValues: { status: from },
        afterValues: { status: RecommendationAssignmentStatus.ESCALATED },
        metadata: {
          escalationType: escalation.type,
          escalationId: escalation.id,
        },
      });

      return true;
    }

    const current = await this.assignmentRepository.findOne({
      where: { id: escalation.assignmentId },
      select: { id: true, status: true },
    });

    if (current?.status === RecommendationAssignmentStatus.ESCALATED) {
      return true;
    }

    await this.escalationRepository.update(
      { id: escalation.id, status: RecommendationEscalationStatus.OPEN },
      {
        status: RecommendationEscalationStatus.CANCELLED,
        resolvedAt: new Date(),
        resolutionReason: 'The assignment changed before it was escalated.',
      },
    );

    return false;
  }

  // ESCALATION STEPS

  private async sendAcceptanceReminder(
    assignment: CaseRecommendationAssignment,
    now: Date,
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
        'Please accept it, or escalate or de-escalate it with a reason.',
      ].join('\n'),
      resourceType: NotificationResourceType.ASSIGNMENT,
      resourceId: assignment.id,
      actionPath: NotificationLinks.assignment(assignment.id),
      // One reminder per day.
      dedupeKey: `${assignment.id}:${this.getNairobiDate(now)}`,
    });
  }

  private async escalateUnaccepted(
    assignment: CaseRecommendationAssignment,
    now: Date,
    days: number,
  ): Promise<void> {
    const escalation = await this.openEscalation(
      assignment,
      RecommendationEscalationType.UNACCEPTED,
      now,
    );
    if (!escalation) return;

    const moved = await this.markEscalated(
      escalation,
      RecommendationAssignmentStatus.PENDING_ACCEPTANCE,
    );
    if (!moved) return;

    await this.notifications.notify({
      recipientUserId: assignment.responsibleUserId,
      event: NotificationEvent.ACCEPTANCE_OVERDUE,
      title: 'MPDSR assignment moved to the PCN Coordinator',
      message: [
        `Dear ${assignment.responsibleUser?.firstName ?? ''},`,
        '',
        `This MPDSR recommendation was not accepted within ${days} day${days === 1 ? '' : 's'}.`,
        'It has been auto-escalated to the PCN Coordinator to reassign or action.',
        '',
        `Case number: ${assignment.recommendation.case.caseNumber}`,
        `Recommendation: ${assignment.recommendation.recommendation}`,
      ].join('\n'),
      resourceType: NotificationResourceType.ASSIGNMENT,
      resourceId: assignment.id,
      actionPath: NotificationLinks.assignment(assignment.id),
      dedupeKey: escalation.id,
    });

    await this.notifyCoordinator(
      escalation,
      NotificationEvent.UNACCEPTED_ESCALATED,
      'MPDSR recommendation auto-escalated to you',
      [
        `An MPDSR recommendation was not accepted within ${days} day${days === 1 ? '' : 's'}.`,
        'Auto-escalated to PCN to reassign or action.',
        '',
        `Case number: ${assignment.recommendation.case.caseNumber}`,
        `Recommendation: ${assignment.recommendation.recommendation}`,
        `Was assigned to: ${this.displayName(assignment.responsibleUser)}`,
        `Implementation deadline: ${assignment.dueDate}`,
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

    const moved = await this.markEscalated(
      escalation,
      RecommendationAssignmentStatus.ACTIVE,
    );
    if (!moved) return;

    await this.notifications.notify({
      recipientUserId: assignment.responsibleUserId,
      event: NotificationEvent.IMPLEMENTATION_OVERDUE,
      title: 'MPDSR recommendation overdue and moved to the PCN Coordinator',
      message: [
        `Dear ${assignment.responsibleUser?.firstName ?? ''},`,
        '',
        'This MPDSR recommendation passed its implementation deadline.',
        'It has been assigned to the PCN Coordinator, who will reassign it with a new completion date.',
        '',
        `Case number: ${assignment.recommendation.case.caseNumber}`,
        `Recommendation: ${assignment.recommendation.recommendation}`,
        `Implementation deadline: ${assignment.dueDate}`,
      ].join('\n'),
      resourceType: NotificationResourceType.ASSIGNMENT,
      resourceId: assignment.id,
      actionPath: NotificationLinks.assignment(assignment.id),
      dedupeKey: escalation.id,
    });

    await this.notifyCoordinator(
      escalation,
      NotificationEvent.IMPLEMENTATION_OVERDUE,
      'Overdue MPDSR recommendation assigned to you',
      [
        'An MPDSR recommendation has passed its implementation deadline.',
        'Please reassign it with a new completion date and a reason.',
        '',
        `Case number: ${assignment.recommendation.case.caseNumber}`,
        `Recommendation: ${assignment.recommendation.recommendation}`,
        `Responsible person: ${this.displayName(assignment.responsibleUser)}`,
        `Implementation deadline: ${assignment.dueDate}`,
      ],
    );
  }

  private async escalateDeclined(
    assignment: CaseRecommendationAssignment,
    now: Date,
    days: number,
  ): Promise<void> {
    const escalation = await this.openEscalation(
      assignment,
      RecommendationEscalationType.DECLINED,
      now,
    );
    if (!escalation) return;

    const moved = await this.markEscalated(
      escalation,
      RecommendationAssignmentStatus.DECLINED,
    );
    if (!moved) return;

    await this.notifyCoordinator(
      escalation,
      NotificationEvent.DECLINED_ASSIGNMENT_ESCALATED,
      'Declined MPDSR recommendation auto-escalated to you',
      [
        `A declined MPDSR recommendation was not reassigned within ${days} day${days === 1 ? '' : 's'}.`,
        'Auto-escalated to PCN to reassign or action.',
        '',
        `Case number: ${assignment.recommendation.case.caseNumber}`,
        `Recommendation: ${assignment.recommendation.recommendation}`,
        `Previously assigned to: ${this.displayName(assignment.responsibleUser)}`,
        `Reason for decline: ${assignment.declineReason ?? 'Not provided'}`,
      ],
    );
  }

  /** Finds or creates the escalation. Returns null if already resolved. */
  private async openEscalation(
    assignment: CaseRecommendationAssignment,
    type: RecommendationEscalationType,
    now: Date,
  ): Promise<RecommendationEscalation | null> {
    // The facility's escalation matrix decides who receives it. With no
    // matrix entry it stays unassigned for any coordinator to claim.
    const coordinator = await this.findMatrixCoordinator(
      this.getResponsibleFacilityId(assignment),
      now,
    );

    return this.createEscalationIfMissing(
      assignment.id,
      type,
      now,
      coordinator ? [coordinator] : [],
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
    coordinators: UserRoleAssignment[],
  ): Promise<RecommendationEscalation> {
    const result = await this.escalationRepository.manager.transaction(
      async (manager) => {
        const current = await manager
          .getRepository(RecommendationEscalation)
          .createQueryBuilder('escalation')
          .setLock('pessimistic_write')
          .where('escalation.id = :id', { id: escalation.id })
          .getOne();

        if (
          !current ||
          current.status !== RecommendationEscalationStatus.OPEN
        ) {
          return {
            escalation: current ?? escalation,
            previousRoleAssignmentId: null as string | null,
            changed: false,
          };
        }

        // Keep the current coordinator while their role is still active,
        // so a claim is never overwritten. Otherwise use the facility's
        // escalation matrix person; with none, it waits to be claimed.
        const now = new Date();
        const currentStillActive = current.coordinatorRoleAssignmentId
          ? await this.coordinatorRoleQuery(manager, now)
              .andWhere('userRoleAssignment.id = :roleAssignmentId', {
                roleAssignmentId: current.coordinatorRoleAssignmentId,
              })
              .getOne()
          : null;

        const coordinator = currentStillActive ?? coordinators[0] ?? null;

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

    // PCN Coordinators may hold the role with or without an organisation
    // scope. Their authority is limited to an open escalation assigned to
    // their exact role assignment.
    const coordinatorAssignments = await roleAssignmentRepository
      .createQueryBuilder('ura')
      .innerJoin('ura.role', 'role')
      .innerJoin('ura.user', 'user')
      .where('ura.userId = :userId', { userId })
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
        .andWhere(
          'escalation.coordinatorRoleAssignmentId IN (:...roleAssignmentIds)',
          {
            roleAssignmentIds: coordinatorAssignments.map((item) => item.id),
          },
        )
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
          'An active PCN Coordinator role assignment is required to claim an escalation.',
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
        'An active PCN Coordinator role assignment is required.',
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
        facilityId:
          caseRecord.responsibleFacilityId ?? caseRecord.facilityId ?? null,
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
        'An active PCN Coordinator role assignment is required to view available escalations.',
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
