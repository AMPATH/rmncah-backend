import {
  DeleteObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface DownloadObjectResult {
  body: Readable;
  contentType?: string;
  contentLength?: number;
  metadata?: Record<string, string>;
  lastModified?: Date;
}

export interface ListObjectsInput {
  prefix?: string;
  continuationToken?: string;
  maxKeys?: number;
}

export interface StoredObject {
  key: string;
  size?: number;
  lastModified?: Date;
  etag?: string;
}

export interface ListObjectsResult {
  objects: StoredObject[];
  isTruncated: boolean;
  nextContinuationToken?: string;
}

export interface UploadObjectInput {
  key: string;
  body: Buffer;
  contentType: string;
  contentLength: number;
  metadata?: Record<string, string>;
}

@Injectable()
export class FileStorageService implements OnModuleDestroy {
  private readonly client: S3Client;
  private readonly bucket: string | undefined;

  constructor(private readonly configService: ConfigService) {
    this.bucket = this.configService.get<string>('STORAGE_BUCKET');

    const region =
      this.configService.get<string>('STORAGE_REGION') ?? 'us-east-1';

    const endpoint = this.configService.get<string>('STORAGE_ENDPOINT');

    const accessKeyId = this.configService.get<string>('STORAGE_ACCESS_KEY_ID');
    const secretAccessKey = this.configService.get<string>(
      'STORAGE_SECRET_ACCESS_KEY',
    );

    if (Boolean(accessKeyId) !== Boolean(secretAccessKey)) {
      throw new Error(
        'STORAGE_ACCESS_KEY_ID and STORAGE_SECRET_ACCESS_KEY must be configured together.',
      );
    }

    this.client = new S3Client({
      region,
      ...(endpoint ? { endpoint } : {}),
      forcePathStyle:
        this.configService.get<boolean>('STORAGE_FORCE_PATH_STYLE') ?? false,
      ...(accessKeyId && secretAccessKey
        ? {
            credentials: {
              accessKeyId,
              secretAccessKey,
            },
          }
        : {}),
    });
  }

  async upload(input: UploadObjectInput): Promise<{ key: string }> {
    this.assertConfigured();
    this.assertValidKey(input.key);

    if (!Buffer.isBuffer(input.body) || input.body.length === 0) {
      throw new InternalServerErrorException(
        'A non-empty file buffer is required.',
      );
    }

    if (input.contentLength !== input.body.length) {
      throw new InternalServerErrorException(
        'The supplied content length does not match the file buffer.',
      );
    }

    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: input.key,
          Body: input.body,
          ContentType: input.contentType,
          ContentLength: input.contentLength,
          Metadata: input.metadata,
        }),
      );

      return { key: input.key };
    } catch {
      throw new ServiceUnavailableException(
        'The file could not be uploaded to object storage.',
      );
    }
  }

  async download(key: string): Promise<DownloadObjectResult> {
    this.assertConfigured();
    this.assertValidKey(key);

    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );

      if (!response.Body) {
        throw new Error('Storage returned an empty object body.');
      }

      const body = Readable.fromWeb(
        response.Body.transformToWebStream() as Parameters<
          typeof Readable.fromWeb
        >[0],
      );

      return {
        body,
        contentType: response.ContentType,
        contentLength: response.ContentLength,
        metadata: response.Metadata,
        lastModified: response.LastModified,
      };
    } catch (error: unknown) {
      const storageError = error as {
        name?: string;
        Code?: string;
        $metadata?: { httpStatusCode?: number };
      };

      if (
        storageError.$metadata?.httpStatusCode === 404 ||
        storageError.name === 'NoSuchKey' ||
        storageError.name === 'NotFound' ||
        storageError.Code === 'NoSuchKey'
      ) {
        throw new NotFoundException('The requested file was not found.');
      }

      throw new ServiceUnavailableException(
        'The stored file could not be downloaded.',
      );
    }
  }

  async list(input: ListObjectsInput = {}): Promise<ListObjectsResult> {
    this.assertConfigured();

    const maxKeys = input.maxKeys ?? 1000;

    if (!Number.isInteger(maxKeys) || maxKeys < 1 || maxKeys > 1000) {
      throw new InternalServerErrorException(
        'The maximum number of listed objects must be between 1 and 1000.',
      );
    }

    if (
      input.continuationToken !== undefined &&
      !input.continuationToken.trim()
    ) {
      throw new InternalServerErrorException(
        'A valid continuation token is required.',
      );
    }

    try {
      const response = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: input.prefix,
          ContinuationToken: input.continuationToken,
          MaxKeys: maxKeys,
        }),
      );

      return {
        objects: (response.Contents ?? [])
          .filter((object) => Boolean(object.Key))
          .map((object) => ({
            key: object.Key!,
            size: object.Size,
            lastModified: object.LastModified,
            etag: object.ETag,
          })),
        isTruncated: response.IsTruncated ?? false,
        nextContinuationToken: response.NextContinuationToken,
      };
    } catch {
      throw new ServiceUnavailableException(
        'Objects could not be listed from storage.',
      );
    }
  }

  async exists(key: string): Promise<boolean> {
    this.assertConfigured();
    this.assertValidKey(key);

    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );

      return true;
    } catch (error: unknown) {
      const storageError = error as {
        name?: string;
        Code?: string;
        $metadata?: { httpStatusCode?: number };
      };

      if (
        storageError.$metadata?.httpStatusCode === 404 ||
        storageError.name === 'NotFound' ||
        storageError.name === 'NoSuchKey' ||
        storageError.Code === 'NoSuchKey'
      ) {
        return false;
      }

      throw new ServiceUnavailableException(
        'The object could not be checked in storage.',
      );
    }
  }

  async delete(key: string): Promise<void> {
    this.assertConfigured();
    this.assertValidKey(key);

    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
    } catch {
      throw new ServiceUnavailableException(
        'The stored file could not be deleted.',
      );
    }
  }

  private assertConfigured(): void {
    if (!this.bucket) {
      throw new ServiceUnavailableException(
        'Object storage is not configured.',
      );
    }
  }

  private assertValidKey(key: string): void {
    if (
      typeof key !== 'string' ||
      !key ||
      key !== key.trim() ||
      key.startsWith('/') ||
      /[\x00-\x1f\x7f]/.test(key) ||
      key.split('/').some((segment) => !segment || segment === '.' || segment === '..')
    ) {
      throw new InternalServerErrorException(
        'A valid object storage key is required.',
      );
    }
  }

  onModuleDestroy(): void {
    this.client.destroy();
  }
}
