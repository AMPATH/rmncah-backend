
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { ContentLibrary } from './entities/content-library.entity.js';

import { CreateContentLibraryDto } from './dto/create-content-library.dto.js';
import { UpdateContentLibraryDto } from './dto/update-content-library.dto.js';
import { ContentLibraryQueryDto } from './dto/content-library-query.dto.js';

import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';

import { LearningMaterialType } from '../learning-materials/enums/learning-material-type.enum.js';
import {
  FileStorageService,
  type DownloadObjectResult,
} from '../../../shared/file-storage/file-storage.service.js';

import { AuditService } from '../../../shared/audit/audit.service.js';
import { AuditAction } from '../../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../../shared/audit/enums/audit-module.enum.js';

@Injectable()
export class ContentLibraryService {
  private readonly logger = new Logger(ContentLibraryService.name);

  constructor(
    @InjectRepository(ContentLibrary)
    private readonly contentLibraryRepository: Repository<ContentLibrary>,

    private readonly audit: AuditService,

    private readonly fileStorage: FileStorageService,
  ) {}

  private async uploadFile(file: Express.Multer.File): Promise<string> {
    const extension = extname(file.originalname).toLowerCase();
    const key = `emonc/content-library/${randomUUID()}${extension}`;

    await this.fileStorage.upload({
      key,
      body: file.buffer,
      contentType: file.mimetype,
      contentLength: file.size,
    });

    return key;
  }

  private async deleteStoredFile(key: string | null): Promise<void> {
    if (!key) return;

    try {
      await this.fileStorage.delete(key);
    } catch (error) {
      this.logger.warn(
        `Could not delete Content Library object ${key}: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      );
    }
  }

  private async toResponse(content: ContentLibrary) {
    const { storageKey, ...response } = content;

    return {
      ...response,
      fileUrl: storageKey
        ? `/api/emonc/content-library/${content.id}/download`
        : content.fileUrl,
    };
  }

  private async findEntity(id: string): Promise<ContentLibrary> {
    const content = await this.contentLibraryRepository.findOne({
      where: { id },
    });

    if (!content) {
      throw new NotFoundException(
        `Content library resource with ID ${id} not found`,
      );
    }

    return content;
  }

  async create(
    createContentLibraryDto: CreateContentLibraryDto,
    file?: Express.Multer.File,
    actorUserId?: string | null,
  ) {
    const { type, externalUrl } = createContentLibraryDto;

    this.validateResource(type, file, externalUrl);

    const storageKey = file ? await this.uploadFile(file) : null;

    const content = this.contentLibraryRepository.create({
      ...createContentLibraryDto,
      fileUrl: null,
      storageKey,
      fileName: file?.originalname ?? null,
      mimeType: file?.mimetype ?? null,
      fileSize: file?.size ?? null,
      externalUrl:
        type === LearningMaterialType.VIDEO
          ? externalUrl ?? null
          : null,
    });

    let saved: ContentLibrary;

    try {
      saved = await this.contentLibraryRepository.save(content);
    } catch (error) {
      await this.deleteStoredFile(storageKey);
      throw error;
    }

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.CREATED,
      actorUserId: actorUserId ?? null,
      entityType: 'CONTENT_LIBRARY_RESOURCE',
      entityId: saved.id,
      description: 'Content library resource created',
      metadata: { type: saved.type, hasUploadedFile: Boolean(file) },
    });

    return this.toResponse(saved);
  }

  async findAll(query: ContentLibraryQueryDto) {
    const {
      page = 1,
      limit = 10,
      type,
      isActive,
    } = query;

    const queryBuilder = this.contentLibraryRepository
      .createQueryBuilder('content');

    if (type) {
      queryBuilder.andWhere('content.type = :type', { type });
    }

    if (isActive !== undefined) {
      queryBuilder.andWhere('content.isActive = :isActive', {
        isActive,
      });
    }

    queryBuilder
      .orderBy('content.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [data, total] = await queryBuilder.getManyAndCount();

    return {
      data: await Promise.all(data.map((content) => this.toResponse(content))),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string) {
    return this.toResponse(await this.findEntity(id));
  }

  async downloadFile(
    id: string,
  ): Promise<
    DownloadObjectResult & {
      fileName: string;
      mimeType: string | null;
    }
  > {
    const content = await this.findEntity(id);

    if (!content.isActive || !content.storageKey) {
      throw new NotFoundException(
        'The requested content library file was not found.',
      );
    }

    const download = await this.fileStorage.download(content.storageKey);

    return {
      ...download,
      fileName: content.fileName ?? 'content-library-file',
      mimeType: content.mimeType,
    };
  }

  async update(
    id: string,
    updateContentLibraryDto: UpdateContentLibraryDto,
    file?: Express.Multer.File,
    actorUserId?: string | null,
  ) {
    const content = await this.findEntity(id);

    const updatedType =
      updateContentLibraryDto.type ?? content.type;

    const updatedExternalUrl =
      updateContentLibraryDto.externalUrl !== undefined
        ? updateContentLibraryDto.externalUrl
        : content.externalUrl;

    this.validateResource(
      updatedType,
      file,
      updatedExternalUrl,
      !file && !content.storageKey && !content.fileUrl,
    );

    const changedKeys = Object.keys(updateContentLibraryDto);
    const current = content as unknown as Record<string, unknown>;
    const previousValues: Record<string, unknown> = {};

    for (const key of changedKeys) {
      previousValues[key] = current[key] ?? null;
    }

    const previousStorageKey = content.storageKey;
    const uploadedStorageKey = file ? await this.uploadFile(file) : null;

    Object.assign(content, updateContentLibraryDto);

    if (file) {
      content.storageKey = uploadedStorageKey;
      content.fileUrl = null;
      content.fileName = file.originalname;
      content.mimeType = file.mimetype;
      content.fileSize = file.size;
    }

    if (updatedType === LearningMaterialType.VIDEO) {
      content.storageKey = null;
      content.fileUrl = null;
      content.fileName = null;
      content.mimeType = null;
      content.fileSize = null;
      content.externalUrl = updatedExternalUrl ?? null;
    } else {
      content.externalUrl = null;
    }

    let saved: ContentLibrary;

    try {
      saved = await this.contentLibraryRepository.save(content);
    } catch (error) {
      await this.deleteStoredFile(uploadedStorageKey);
      throw error;
    }

    if (previousStorageKey && previousStorageKey !== saved.storageKey) {
      await this.deleteStoredFile(previousStorageKey);
    }

    const savedValues = saved as unknown as Record<string, unknown>;
    const beforeValues: Record<string, unknown> = {};
    const afterValues: Record<string, unknown> = {};

    for (const key of changedKeys) {
      const next = savedValues[key] ?? null;

      if (JSON.stringify(previousValues[key]) !== JSON.stringify(next)) {
        beforeValues[key] = previousValues[key];
        afterValues[key] = next;
      }
    }

    if (Object.keys(afterValues).length > 0 || file) {
      await this.audit.recordSafe({
        module: AuditModule.EMONC,
        action: AuditAction.UPDATED,
        actorUserId: actorUserId ?? null,
        entityType: 'CONTENT_LIBRARY_RESOURCE',
        entityId: id,
        description: 'Content library resource updated',
        beforeValues,
        afterValues,
        metadata: { fileReplaced: Boolean(file) },
      });
    }

    return this.toResponse(saved);
  }

  async deactivate(
    id: string,
    actorUserId?: string | null,
  ) {
    const content = await this.findEntity(id);

    content.isActive = false;

    const saved = await this.contentLibraryRepository.save(content);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.DEACTIVATED,
      actorUserId: actorUserId ?? null,
      entityType: 'CONTENT_LIBRARY_RESOURCE',
      entityId: id,
      description: 'Content library resource deactivated',
      beforeValues: { isActive: true },
      afterValues: { isActive: false },
    });

    return this.toResponse(saved);
  }

  async remove(
    id: string,
    actorUserId?: string | null,
  ): Promise<{ message: string }> {
    const content = await this.findEntity(id);

    const removedType = content.type;
    const removedStorageKey = content.storageKey;

    await this.contentLibraryRepository.remove(content);

    await this.deleteStoredFile(removedStorageKey);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.DELETED,
      actorUserId: actorUserId ?? null,
      entityType: 'CONTENT_LIBRARY_RESOURCE',
      entityId: id,
      description: 'Content library resource deleted',
      metadata: { type: removedType },
    });

    return {
      message: 'Content library resource deleted successfully',
    };
  }

  private validateResource(
    type: LearningMaterialType,
    file?: Express.Multer.File,
    externalUrl?: string | null,
    allowMissingFile = false,
  ): void {
    if (type === LearningMaterialType.VIDEO) {
      if (!externalUrl) {
        throw new BadRequestException(
          'An external video URL is required for VIDEO resources',
        );
      }

      if (file) {
        throw new BadRequestException(
          'VIDEO resources must use an external URL, not an uploaded file',
        );
      }

      return;
    }

    if (!file && !allowMissingFile) {
      throw new BadRequestException(
        'A file upload is required for EBOOK and SLIDES resources',
      );
    }

    if (!file) return;

    if (
      type === LearningMaterialType.EBOOK &&
      file.mimetype !== 'application/pdf'
    ) {
      throw new BadRequestException(
        'EBOOK resources must be PDF files',
      );
    }

    if (
      type === LearningMaterialType.SLIDES &&
      ![
        'application/vnd.ms-powerpoint',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      ].includes(file.mimetype)
    ) {
      throw new BadRequestException(
        'SLIDES resources must be PPT or PPTX files',
      );
    }
  }
}
