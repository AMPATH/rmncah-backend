
import {
  Controller,
  Get,
  Patch,
  Delete,
  Param,
  Query,
  Req,
  ParseUUIDPipe,
  ParseIntPipe,
  DefaultValuePipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';

import { NotificationsService } from './notifications.service.js';

interface AuthenticatedRequest {
  user: {
    id: string;
  };
}

@Controller('emonc/notifications')
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
  ) {}

  /**
   * Get notifications belonging to the authenticated user.
   *
   * GET /api/emonc/notifications?page=1&limit=20
   */
  @Get()
  async findMyNotifications(
    @Req() request: AuthenticatedRequest,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe)
    page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe)
    limit: number,
  ) {
    return this.notificationsService.findMyNotifications(
      request.user.id,
      page,
      limit,
    );
  }

  /**
   * Get the authenticated user's unread notification count.
   *
   * GET /api/emonc/notifications/unread-count
   */
  @Get('unread-count')
  async getUnreadCount(
    @Req() request: AuthenticatedRequest,
  ) {
    const count = await this.notificationsService.getUnreadCount(
      request.user.id,
    );

    return { unreadCount: count };
  }

  /**
   * Mark one notification as read.
   *
   * PATCH /api/emonc/notifications/:id/read
   */
  @Patch(':id/read')
  async markAsRead(
    @Param('id', ParseUUIDPipe) notificationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.notificationsService.markAsRead(
      notificationId,
      request.user.id,
    );
  }

  /**
   * Mark all notifications as read.
   *
   * PATCH /api/emonc/notifications/read-all
   */
  @Patch('read-all')
  async markAllAsRead(
    @Req() request: AuthenticatedRequest,
  ) {
    return this.notificationsService.markAllAsRead(
      request.user.id,
    );
  }

  /**
   * Delete one notification belonging to the authenticated user.
   *
   * DELETE /api/emonc/notifications/:id
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteNotification(
    @Param('id', ParseUUIDPipe) notificationId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    await this.notificationsService.deleteNotification(
      notificationId,
      request.user.id,
    );
  }
}
