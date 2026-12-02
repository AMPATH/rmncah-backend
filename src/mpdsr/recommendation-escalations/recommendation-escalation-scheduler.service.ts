import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { NotificationsService } from '../notifications/notifications.service.js';
import { RecommendationEscalationsService } from './recommendation-escalations.service.js';

@Injectable()
export class RecommendationEscalationSchedulerService {
  private readonly logger = new Logger(
    RecommendationEscalationSchedulerService.name,
  );

  // Guards against overlap inside one instance. Across instances the DB
  // unique keys and delivery claims keep everything idempotent.
  private escalationsRunning = false;
  private deliveriesRunning = false;

  /**
   * Hourly, Nairobi time.
   * Acceptance reminders are sent daily from one day after assignment
   * creation until the assignment is accepted.
   * Unaccepted assignments are escalated after the facility matrix period
   * (default 3 days) to the configured PCN Coordinator.
   * Declined assignments follow the same matrix period, counted from decline.
   * Overdue assignments are escalated the day after their due date.
   * Due-date reminders are sent daily within the next 7 days.
   * Open escalations are checked against the current escalation matrix
   * coordinator.
   */
  @Cron(CronExpression.EVERY_HOUR, {
    name: 'mpdsr-recommendation-escalations',
    timeZone: 'Africa/Nairobi',
  })
  async runEscalations(): Promise<void> {
    if (this.escalationsRunning) return;
    this.escalationsRunning = true;

    try {
      const now = new Date();

      const stages: Array<[string, () => Promise<void>]> = [
        [
          'pending acceptance',
          () => this.escalations.processPendingAcceptanceAssignments(now),
        ],
        [
          'overdue implementation',
          () => this.escalations.processOverdueAssignments(now),
        ],
        [
          'declined assignments',
          () => this.escalations.processDeclinedAssignments(now),
        ],
        [
          'due-date reminders',
          () => this.escalations.processDueDateReminders(now),
        ],
        [
          'open escalation coordinator checks',
          () => this.escalations.processOpenEscalations(now),
        ],
      ];

      for (const [name, stage] of stages) {
        try {
          await stage();
        } catch (error) {
          this.logger.error(
            `Scheduled ${name} escalation processing failed`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }
    } finally {
      this.escalationsRunning = false;
    }
  }

  /** Retries failed, stale-pending and crashed email deliveries. */
  @Cron(CronExpression.EVERY_10_MINUTES, {
    name: 'mpdsr-notification-delivery-retry',
    timeZone: 'Africa/Nairobi',
  })
  async retryDeliveries(): Promise<void> {
    if (this.deliveriesRunning) return;
    this.deliveriesRunning = true;

    try {
      const processed = await this.notifications.retryPendingDeliveries();
      if (processed > 0) {
        this.logger.log(`Retried ${processed} notification deliveries`);
      }
    } catch (error) {
      this.logger.error(
        'Notification delivery retry failed',
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.deliveriesRunning = false;
    }
  }

  constructor(
    private readonly escalations: RecommendationEscalationsService,
    private readonly notifications: NotificationsService,
  ) {}
}
