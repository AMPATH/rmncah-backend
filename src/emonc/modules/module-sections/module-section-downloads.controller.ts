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

    const downloadUrl = await this.moduleSectionsService.downloadPdf(
      id,
      userId,
      progressId,
    );

    response.redirect(downloadUrl);
  }
}
