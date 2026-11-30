import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { EmailModule } from '../../shared/email/email.module.js';
import { User } from '../../shared/users/entities/user.entity.js';
import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';

import { Notification } from './entities/notification.entity.js';
import { NotificationDelivery } from './entities/notification-delivery.entity.js';
import { NotificationRecipientsService } from './notification-recipients.service.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

@Module({
  imports: [
    EmailModule,
    TypeOrmModule.forFeature([
      Notification,
      NotificationDelivery,
      User,
      UserRoleAssignment,
    ]),
  ],
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationRecipientsService],
  exports: [NotificationsService, NotificationRecipientsService],
})
export class NotificationsModule {}
