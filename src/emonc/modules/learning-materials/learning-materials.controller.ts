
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
  UploadedFile,
  UseGuards,
  UseInterceptors,
  StreamableFile,
} from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';

import { diskStorage } from 'multer';
import { extname } from 'node:path';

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

const learningMaterialUploadInterceptor = FileInterceptor('file', {
  storage: diskStorage({
    destination: './uploads/learning-materials',
    filename: (req, file, callback) => {
      const uniqueSuffix =
        `${Date.now()}-${Math.round(Math.random() * 1e9)}`;

      callback(
        null,
        `${uniqueSuffix}${extname(file.originalname)}`,
      );
    },
  }),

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

@Controller('emonc/learning-materials')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LearningMaterialsController {
  constructor(
    private readonly learningMaterialsService: LearningMaterialsService,
  ) {}

  // Create a learning material.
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

  // Retrieve materials belonging to a training module.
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

  // Download a learning material.
  // Actual access is checked by the service.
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
  ): Promise<StreamableFile> {
    const userId = req.user.id;

    if (!userId) {
      throw new BadRequestException(
        'Authenticated user ID is missing',
      );
    }

    return this.learningMaterialsService.download(id, userId);
  }

  // Retrieve one learning material.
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
    return this.learningMaterialsService.findOne(id);
  }

  // Update a learning material.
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

  // Delete a learning material.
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
