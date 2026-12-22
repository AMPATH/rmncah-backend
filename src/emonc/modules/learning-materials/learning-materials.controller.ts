
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';

import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { pipeline } from 'node:stream/promises';

import { LearningMaterialsService } from './learning-materials.service.js';

import { CreateLearningMaterialDto } from './dto/create-learning-material.dto.js';
import { UpdateLearningMaterialDto } from './dto/update-learning-material.dto.js';
import { LearningMaterialQueryDto } from './dto/learning-material-query.dto.js';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';

import { RolesGuard } from '../../../shared/rbac/roles/guards/roles.guard.js';
import { Roles } from '../../../shared/rbac/roles/decorators/roles.decorator.js';

import { SystemModule } from '../../../shared/rbac/enum/system-module.enum.js';
import { EmoncRole } from '../../../shared/enums/emonc-role.enum.js';

import type { AuthenticatedUser } from '../../../auth/interfaces/authenticated-user.interface.js';

interface AuthenticatedRequest {
  user: AuthenticatedUser;
}

const allowedMimeTypes = [
  'application/pdf',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/wps-office.docx',
];

const learningMaterialUploadInterceptor = FileInterceptor('file', {
  storage: memoryStorage(),

  limits: {
    fileSize: 5 * 1024 * 1024,
  },

  fileFilter: (req, file, callback) => {
    if (!allowedMimeTypes.includes(file.mimetype)) {
      return callback(
        new BadRequestException(
          'Only PDF, PPT, PPTX and DOCX files are allowed',
        ),
        false,
      );
    }

    callback(null, true);
  },
});

@Controller('emonc/learning-materials')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LearningMaterialsController {
  constructor(
    private readonly learningMaterialsService: LearningMaterialsService,
  ) {}

  @Post()
  @Roles(SystemModule.EMONC, EmoncRole.PROGRAM_LEAD)
  @UseInterceptors(learningMaterialUploadInterceptor)
  create(
    @Body() createLearningMaterialDto: CreateLearningMaterialDto,
    @Req() req: AuthenticatedRequest,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.learningMaterialsService.create(
      createLearningMaterialDto,
      file,
      req.user.id ?? null,
    );
  }

  @Get('module/:trainingModuleId')
  @Roles(
    SystemModule.EMONC,
    EmoncRole.PROGRAM_LEAD,
    EmoncRole.MENTOR,
    EmoncRole.MENTEE,
  )
  findAll(
    @Param('trainingModuleId', ParseUUIDPipe)
    trainingModuleId: string,
    @Query() query: LearningMaterialQueryDto,
  ) {
    return this.learningMaterialsService.findAll(
      trainingModuleId,
      query,
    );
  }

  @Get(':id/download')
  @Roles(
    SystemModule.EMONC,
    EmoncRole.PROGRAM_LEAD,
    EmoncRole.MENTOR,
    EmoncRole.MENTEE,
  )
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
    @Res() response: Response,
  ): Promise<void> {
    const userId = req.user.id;

    if (!userId) {
      throw new BadRequestException(
        'Authenticated user ID is missing',
      );
    }

    const file =
      await this.learningMaterialsService.download(id, userId);

    const allowedDownloadMimeTypes = [
      'application/pdf',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/wps-office.docx',
    ];

    const mimeType =
      file.mimeType && allowedDownloadMimeTypes.includes(file.mimeType)
        ? file.mimeType
        : 'application/octet-stream';

    const safeFileName =
      file.fileName
        .replace(/[\\/\r\n\x00-\x1f\x7f"]/g, '_')
        .trim() || 'learning-material';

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

  @Get(':id')
  @Roles(
    SystemModule.EMONC,
    EmoncRole.PROGRAM_LEAD,
    EmoncRole.MENTOR,
    EmoncRole.MENTEE,
  )
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.learningMaterialsService.findOneResponse(id);
  }

  @Patch(':id')
  @Roles(SystemModule.EMONC, EmoncRole.PROGRAM_LEAD)
  @UseInterceptors(learningMaterialUploadInterceptor)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateLearningMaterialDto: UpdateLearningMaterialDto,
    @Req() req: AuthenticatedRequest,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.learningMaterialsService.update(
      id,
      updateLearningMaterialDto,
      file,
      req.user.id ?? null,
    );
  }

  @Delete(':id')
  @Roles(SystemModule.EMONC, EmoncRole.PROGRAM_LEAD)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.learningMaterialsService.remove(
      id,
      req.user.id ?? null,
    );
  }
}
