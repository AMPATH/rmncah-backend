import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';

import type { Response } from 'express';
import { pipeline } from 'node:stream/promises';

import { ModuleSectionsService } from './module-sections.service.js';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';
import type { AuthenticatedUser } from '../../../auth/interfaces/authenticated-user.interface.js';

import { RolesGuard } from '../../../shared/rbac/roles/guards/roles.guard.js';
import { Roles } from '../../../shared/rbac/roles/decorators/roles.decorator.js';

import { SystemModule } from '../../../shared/rbac/enum/system-module.enum.js';
import { EmoncRole } from '../../../shared/enums/emonc-role.enum.js';

@Controller('emonc/module-sections')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(
  SystemModule.EMONC,
  EmoncRole.PROGRAM_LEAD,
  EmoncRole.MENTOR,
  EmoncRole.MENTEE,
)
export class ModuleSectionDownloadsController {
  constructor(
    private readonly moduleSectionsService: ModuleSectionsService,
  ) {}

  @Get(':id/pdf/download')
  async downloadPdf(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('progressId') progressId: string | undefined,
    @Req() req: { user: AuthenticatedUser },
    @Res() response: Response,
  ): Promise<void> {
    const userId = req.user.id;

    if (!userId) {
      throw new BadRequestException(
        'Authenticated user ID is missing',
      );
    }

    const file = await this.moduleSectionsService.downloadPdf(
      id,
      userId,
      progressId,
    );

    const safeFileName = file.fileName
      .replace(/[\r\n"]/g, '_')
      .replace(/[\/\\]/g, '_')
      .replace(/[\u0000-\u001f\u007f]/g, '_');

    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="module-section.pdf"; filename*=UTF-8''${encodeURIComponent(safeFileName)}`,
    );
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'private, no-store');

    if (file.contentLength !== undefined) {
      response.setHeader('Content-Length', file.contentLength);
    }

    try {
      await pipeline(file.body, response);
    } catch (error: unknown) {
      if (response.headersSent) {
        response.destroy(
          error instanceof Error ? error : new Error('PDF stream failed'),
        );
        return;
      }

      throw error;
    }
  }
}
