import {
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';

import { NotificationsService } from '../notifications/notifications.service.js';
import { NotificationRecipientsService } from '../notifications/notification-recipients.service.js';
import { NotificationLinks } from '../notifications/notification-links.js';
import {
  NotificationEvent,
  NotificationResourceType,
} from '../notifications/enums/notification.enum.js';
import { CasesService } from '../cases/cases.service.js';
import { Case } from '../cases/entities/case.entity.js';
import { CaseStatus } from '../cases/enums/case.enum.js';
import { CaseRecommendation } from '../recommendations/entities/case-recommendation.entity.js';
import { CaseRecommendationAssignment } from '../recommendation-assignments/entities/case-recommendation-assignment.entity.js';
import { RecommendationAssignmentStatus } from '../recommendation-assignments/enums/recommendation-assignment.enum.js';
import { RecommendationCompletionSubmission } from '../recommendation-activities/entities/recommendation-completion-submission.entity.js';
import { RecommendationCompletionStatus } from '../recommendation-activities/enums/recommendation-completion-status.enum.js';

import { CaseApproval } from './entities/case-approval.entity.js';
import { CaseApprovalDecision } from './enums/case-approval.enum.js';
import { DecideCaseClosureDto } from './dto/decide-case-closure.dto.js';

import { AuditService } from '../../shared/audit/audit.service.js';
import { AuditAction } from '../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../shared/audit/enums/audit-module.enum.js';

const CLOSABLE_STATUSES: CaseStatus[] = [
  CaseStatus.REVIEW_COMPLETED,
  CaseStatus.RESPONSE_IN_PROGRESS,
];

export interface ClosureReadiness {
  caseStatus: CaseStatus;
  statusAllowsClosure: boolean;
  totalActiveRecommendations: number;
  outstandingRecommendations: Array<{
    recommendationId: string;
    recommendation: string;
  }>;
  canApprove: boolean;
}

@Injectable()
export class ApprovalsService {
  private readonly logger = new Logger(ApprovalsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly casesService: CasesService,
    private readonly notifications: NotificationsService,
    private readonly recipients: NotificationRecipientsService,

    private readonly audit: AuditService,
  ) {}

  /** Checklist the Chair sees before deciding. */
  async getReadiness(
    caseId: string,
    userId: string,
    assignmentId: string,
  ): Promise<ClosureReadiness> {
    const caseRecord = await this.casesService.findOne(
      caseId,
      userId,
      assignmentId,
    );

    return this.buildReadiness(
      this.dataSource.manager,
      caseRecord.id,
      caseRecord.status,
    );
  }

  async findHistory(caseId: string, userId: string, assignmentId: string) {
    await this.casesService.findOne(caseId, userId, assignmentId);

    return this.dataSource.getRepository(CaseApproval).find({
      where: { caseId },
      order: { decidedAt: 'DESC' },
    });
  }

  /**
   * The Facility MPDSR Chair approves final case closure.
   * Readiness is checked and approval/status changes commit atomically.
   */
  async decideClosure(
    caseId: string,
    dto: DecideCaseClosureDto,
    userId: string,
    organizationAssignmentId: string,
  ) {
    // Assignment-scoped case access.
    const accessibleCase = await this.casesService.findOne(
      caseId,
      userId,
      organizationAssignmentId,
    );

    const facilityId =
      accessibleCase.responsibleFacilityId ?? accessibleCase.facilityId;

    if (!facilityId) {
      throw new ConflictException(
        'The case has no responsible facility. A Facility MPDSR Chair cannot be identified.',
      );
    }

    const remarks = dto.remarks?.trim() || null;

    const result = await this.dataSource.transaction(async (manager) => {
      await this.casesService.assertFacilityChair(
        manager,
        userId,
        organizationAssignmentId,
        facilityId,
      );

      // Lock the case so completions/reassignments cannot race the decision.
      const caseRecord = await manager
        .getRepository(Case)
        .createQueryBuilder('case')
        .setLock('pessimistic_write')
        .where('case.id = :caseId', { caseId })
        .getOne();

      if (!caseRecord) {
        throw new ConflictException('The case was not found.');
      }

      if (!CLOSABLE_STATUSES.includes(caseRecord.status)) {
        throw new ConflictException(
          `A closure decision cannot be made while the case is ${caseRecord.status}.`,
        );
      }

      const approvalRepository = manager.getRepository(CaseApproval);

      const readiness = await this.buildReadiness(
        manager,
        caseId,
        caseRecord.status,
      );

      if (!readiness.canApprove) {
        throw new ConflictException({
          message:
            'The case cannot be closed until every recommendation has a verified completion.',
          outstandingRecommendations: readiness.outstandingRecommendations,
        });
      }

      const approval = await approvalRepository.save(
        approvalRepository.create({
          caseId,
          decision: CaseApprovalDecision.APPROVED,
          decidedBy: userId,
          remarks,
        }),
      );

      await this.audit.record(
        {
          module: AuditModule.MPDSR,
          action: AuditAction.APPROVED,
          actorUserId: userId,
          entityType: 'CASE_APPROVAL',
          entityId: approval.id,
          description: 'MPDSR case closure approved by Facility Chair',
          afterValues: { decision: approval.decision, caseId },
        },
        manager,
      );

      // Same transaction: approval and status change commit together.
      const closedCase = await this.casesService.closeCase(
        manager,
        caseId,
        userId,
        remarks,
      );

      return { approval, caseStatus: closedCase.status };
    });

    // Notifications happen after the decision transaction commits.
    await this.notifyClosureDecision(
      accessibleCase.id,
      accessibleCase.caseNumber,
      accessibleCase.reportedBy,
      facilityId,
    );

    return result;
  }

  /**
   * Called after a completion is verified. It notifies Facility Chairs
   * when every active recommendation has a verified current assignment.
   */
  async notifyIfReadyForClosure(caseId: string): Promise<void> {
    try {
      const caseRecord = await this.dataSource.getRepository(Case).findOne({
        where: { id: caseId },
      });

      if (!caseRecord || !CLOSABLE_STATUSES.includes(caseRecord.status)) {
        return;
      }

      const readiness = await this.buildReadiness(
        this.dataSource.manager,
        caseRecord.id,
        caseRecord.status,
      );

      if (!readiness.canApprove) {
        return;
      }

      const facilityId =
        caseRecord.responsibleFacilityId ?? caseRecord.facilityId;

      if (!facilityId) {
        return;
      }

      const chairs = await this.recipients.findFacilityRoleHolders(
        facilityId,
        ['FACILITY_CHAIR'],
      );

      for (const recipientUserId of this.recipients.uniqueUserIds(chairs)) {
        await this.notifications.notify({
          recipientUserId,
          event: NotificationEvent.CASE_READY_FOR_CLOSURE,
          title: 'Case ready for closure',
          message: `Case ${caseRecord.caseNumber} has verified completion of all active recommendations and is ready for your closure decision.`,
          resourceType: NotificationResourceType.CASE,
          resourceId: caseRecord.id,
          actionPath: NotificationLinks.case(caseRecord.id),
          dedupeKey: `case-ready-${caseRecord.id}`,
        });
      }
    } catch (error) {
      this.logger.error(
        `Failed to send case-ready-for-closure notification for case ${caseId}.`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async notifyClosureDecision(
    caseId: string,
    caseNumber: string,
    reporterUserId: string,
    facilityId: string,
  ): Promise<void> {
    try {
      const chairs = await this.recipients.findFacilityRoleHolders(
        facilityId,
        ['FACILITY_CHAIR'],
      );

      const recipients = new Set(
        this.recipients.uniqueUserIds(chairs),
      );
      recipients.add(reporterUserId);

      for (const recipientUserId of recipients) {
        await this.notifications.notify({
          recipientUserId,
          event: NotificationEvent.CASE_CLOSED,
          title: 'Case closed',
          message: `Case ${caseNumber} has been approved for closure.`,
          resourceType: NotificationResourceType.CASE,
          resourceId: caseId,
          actionPath: NotificationLinks.case(caseId),
          dedupeKey: `case-closed-${caseId}-${recipientUserId}`,
        });
      }
    } catch (error) {
      this.logger.error(
        `Failed to send closure decision notifications for case ${caseId}.`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // READINESS

  private async buildReadiness(
    manager: EntityManager,
    caseId: string,
    status: CaseStatus,
  ): Promise<ClosureReadiness> {
    const recommendations = await manager
      .getRepository(CaseRecommendation)
      .find({ where: { caseId, isActive: true } });

    const recommendationIds = recommendations.map((item) => item.id);

    // Load every assignment so an older completed assignment cannot satisfy
    // closure readiness after it has been superseded by a reassignment.
    const assignments = recommendationIds.length
      ? await manager.getRepository(CaseRecommendationAssignment).find({
          where: { recommendationId: In(recommendationIds) },
        })
      : [];

    // An assignment is current when no later assignment references it as
    // previousAssignmentId.
    const supersededAssignmentIds = new Set(
      assignments
        .map((assignment) => assignment.previousAssignmentId)
        .filter((id): id is string => id !== null && id !== undefined),
    );

    const currentAssignments = assignments.filter(
      (assignment) => !supersededAssignmentIds.has(assignment.id),
    );

    const currentByRecommendation = new Map<
      string,
      CaseRecommendationAssignment[]
    >();

    for (const assignment of currentAssignments) {
      const existing =
        currentByRecommendation.get(assignment.recommendationId) ?? [];
      existing.push(assignment);
      currentByRecommendation.set(assignment.recommendationId, existing);
    }

    const currentAssignmentIds = currentAssignments.map(
      (assignment) => assignment.id,
    );

    const submissions = currentAssignmentIds.length
      ? await manager.getRepository(RecommendationCompletionSubmission).find({
          where: { assignmentId: In(currentAssignmentIds) },
          order: { submittedAt: 'DESC' },
        })
      : [];

    // Ordered newest first, so the first row per assignment is the latest.
    const latestSubmission = new Map<
      string,
      RecommendationCompletionSubmission
    >();

    for (const submission of submissions) {
      if (!latestSubmission.has(submission.assignmentId)) {
        latestSubmission.set(submission.assignmentId, submission);
      }
    }

    const outstanding = recommendations
      .filter((recommendation) => {
        const current = currentByRecommendation.get(recommendation.id) ?? [];

        // Missing or ambiguous current assignments must never be treated
        // as complete.
        if (current.length !== 1) {
          return true;
        }

        const assignment = current[0];

        if (assignment.status !== RecommendationAssignmentStatus.COMPLETED) {
          return true;
        }

        return (
          latestSubmission.get(assignment.id)?.status !==
          RecommendationCompletionStatus.VERIFIED
        );
      })
      .map((recommendation) => ({
        recommendationId: recommendation.id,
        recommendation: recommendation.recommendation,
      }));

    const statusAllowsClosure = CLOSABLE_STATUSES.includes(status);

    return {
      caseStatus: status,
      statusAllowsClosure,
      totalActiveRecommendations: recommendations.length,
      outstandingRecommendations: outstanding,
      canApprove: statusAllowsClosure && outstanding.length === 0,
    };
  }
}
