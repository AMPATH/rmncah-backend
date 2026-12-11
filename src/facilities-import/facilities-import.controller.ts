import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface.js';
import { SystemModule } from '../shared/rbac/enum/system-module.enum.js';
import { RequirePermissions } from '../shared/rbac/authorization/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../shared/rbac/authorization/guards/permissions.guard.js';
import { FacilitiesImportService } from './facilities-import.service.js';

const uploadExcel = () =>
  FileInterceptor('file', {
    storage: memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_request, file, callback) => {
      const isXlsx =
        file.originalname.toLowerCase().endsWith('.xlsx') &&
        [
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/octet-stream',
          'application/zip',
        ].includes(file.mimetype);

      if (!isXlsx) {
        return callback(
          new BadRequestException('Upload an Excel .xlsx workbook.'),
          false,
        );
      }

      callback(null, true);
    },
  });

@Controller('facilities-import')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class FacilitiesImportController {
  constructor(private readonly importService: FacilitiesImportService) {}

  @Get('template')
  @RequirePermissions(SystemModule.PLATFORM, 'platform.facilities.import')
  async template(@Res() response: Response) {
    const buffer = await this.importService.createTemplate();

    response.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    response.setHeader(
      'Content-Disposition',
      'attachment; filename="rmncah-facilities-import-template.xlsx"',
    );
    response.send(buffer);
  }

  @Post('preview')
  @UseInterceptors(uploadExcel())
  @RequirePermissions(SystemModule.PLATFORM, 'platform.facilities.import')
  preview(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Excel workbook is required.');
    }
    return this.importService.preview(file);
  }

  @Post('confirm')
  @UseInterceptors(uploadExcel())
  @RequirePermissions(SystemModule.PLATFORM, 'platform.facilities.import')
  confirm(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body('fingerprint') fingerprint: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!file) {
      throw new BadRequestException('Excel workbook is required.');
    }
    return this.importService.confirm(file, fingerprint, user.id);
  }
}
