
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  BadRequestException,
  Req,
  Res,
} from '@nestjs/common';

import type { Response } from 'express';
import { pipeline } from 'node:stream/promises';

import { FileInterceptor } from '@nestjs/platform-express';

import { memoryStorage } from 'multer';

import { ContentLibraryService } from './content-library.service.js';

import { CreateContentLibraryDto } from './dto/create-content-library.dto.js';
import { UpdateContentLibraryDto } from './dto/update-content-library.dto.js';
import { ContentLibraryQueryDto } from './dto/content-library-query.dto.js';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';

import { RolesGuard } from '../../../shared/rbac/roles/guards/roles.guard.js';
import { Roles } from '../../../shared/rbac/roles/decorators/roles.decorator.js';

import { SystemModule } from '../../../shared/rbac/enum/system-module.enum.js';
import { EmoncRole } from '../../../shared/enums/emonc-role.enum.js';

const contentLibraryUpload = () =>
  FileInterceptor('file', {
    storage: memoryStorage(),

    limits: {
      fileSize: 5 * 1024 * 1024,
    },

    fileFilter: (req, file, callback) => {
      const allowedMimeTypes = [
        'application/pdf',
        'application/vnd.ms-powerpoint',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      ];

      if (!allowedMimeTypes.includes(file.mimetype)) {
        return callback(
          new BadRequestException(
            'Only PDF, PPT and PPTX files are allowed',
          ),
          false,
        );
      }

      callback(null, true);
    },
  });

@Controller('emonc/content-library')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(SystemModule.EMONC, EmoncRole.PROGRAM_LEAD)
export class ContentLibraryController {
  constructor(
    private readonly contentLibraryService: ContentLibraryService,
  ) {}

  // Create a content library resource
  @Post()
  @UseInterceptors(contentLibraryUpload())
  create(
    @Body() dto: CreateContentLibraryDto,
    @Req() req: { user?: { id?: string; userId?: string } },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.contentLibraryService.create(dto, file, req.user?.id ?? req.user?.userId ?? null);
  }

  // Retrieve all resources with pagination and filters
  @Get()
  findAll(@Query() query: ContentLibraryQueryDto) {
    return this.contentLibraryService.findAll(query);
  }

  // Stream an uploaded resource through the authenticated API.
  @Get(':id/download')
  async downloadFile(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ): Promise<void> {
    const file = await this.contentLibraryService.downloadFile(id);

    const allowedMimeTypes = [
      'application/pdf',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ];

    const mimeType =
      file.mimeType && allowedMimeTypes.includes(file.mimeType)
        ? file.mimeType
        : 'application/octet-stream';

    const safeFileName =
      file.fileName
        .replace(/[\\/\r\n\x00-\x1f\x7f"]/g, '_')
        .trim() || 'content-library-file';

    const encodedFileName = encodeURIComponent(safeFileName).replace(
      /['()*]/g,
      (character) =>
        `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
    );

    response.setHeader('Content-Type', mimeType);
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="download"; filename*=UTF-8''${encodedFileName}`,
    );
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'private, no-store');

    if (
      typeof file.contentLength === 'number' &&
      Number.isSafeInteger(file.contentLength) &&
      file.contentLength >= 0
    ) {
      response.setHeader('Content-Length', file.contentLength);
    }

    try {
      await pipeline(file.body, response);
    } catch (error) {
      if (response.headersSent) {
        response.destroy(
          error instanceof Error ? error : new Error('File streaming failed'),
        );
        return;
      }

      throw error;
    }
  }

  // Retrieve one resource
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.contentLibraryService.findOne(id);
  }

  // Update resource details or replace its file
  @Patch(':id')
  @UseInterceptors(contentLibraryUpload())
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateContentLibraryDto,
    @Req() req: { user?: { id?: string; userId?: string } },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.contentLibraryService.update(id, dto, file, req.user?.id ?? req.user?.userId ?? null);
  }

  // Deactivate a resource
  @Patch(':id/deactivate')
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: { user?: { id?: string; userId?: string } },
  ) {
    return this.contentLibraryService.deactivate(id, req.user?.id ?? req.user?.userId ?? null);
  }

  // Delete a resource
  @Delete(':id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: { user?: { id?: string; userId?: string } },
  ) {
    return this.contentLibraryService.remove(id, req.user?.id ?? req.user?.userId ?? null);
  }
}
