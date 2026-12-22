
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';

import { ModuleSectionsService } from './module-sections.service.js';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { CreateModuleSectionDto } from './dto/create-module-section.dto.js';
import { UpdateModuleSectionDto } from './dto/update-module-section.dto.js';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';
import type { AuthenticatedUser } from '../../../auth/interfaces/authenticated-user.interface.js';

import { RolesGuard } from '../../../shared/rbac/roles/guards/roles.guard.js';
import { Roles } from '../../../shared/rbac/roles/decorators/roles.decorator.js';

import { SystemModule } from '../../../shared/rbac/enum/system-module.enum.js';
import { EmoncRole } from '../../../shared/enums/emonc-role.enum.js';

@Controller('emonc/module-sections')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(SystemModule.EMONC, EmoncRole.PROGRAM_LEAD)
export class ModuleSectionsController {
  constructor(
    private readonly moduleSectionsService: ModuleSectionsService,
  ) {}

  @Post()
  create(
    @Body() createModuleSectionDto: CreateModuleSectionDto,
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.moduleSectionsService.create(
      createModuleSectionDto,
      req.user.id ?? null,
    );
  }

  @Get('module/:moduleId')
  findAll(
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
  ) {
    return this.moduleSectionsService.findAllResponse(moduleId);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.moduleSectionsService.findOneResponse(id);
  }

  @Post(':id/pdf')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: (_req, file, callback) => {
        if (file.mimetype !== 'application/pdf') {
          return callback(
            new BadRequestException('Only PDF files are allowed'),
            false,
          );
        }

        callback(null, true);
      },
    }),
  )
  uploadPdf(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.moduleSectionsService.uploadPdf(
      id,
      file,
      req.user.id ?? null,
    );
  }

  @Delete(':id/pdf')
  removePdf(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.moduleSectionsService.removePdf(
      id,
      req.user.id ?? null,
    );
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateModuleSectionDto: UpdateModuleSectionDto,
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.moduleSectionsService.update(
      id,
      updateModuleSectionDto,
      req.user.id ?? null,
    );
  }

  @Delete(':id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.moduleSectionsService.remove(
      id,
      req.user.id ?? null,
    );
  }
}
