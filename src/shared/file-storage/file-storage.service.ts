import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  Injectable,
  InternalServerErrorException,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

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
  private readonly urlExpiresIn: number;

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

    this.urlExpiresIn =
      this.configService.get<number>('STORAGE_PRESIGNED_URL_EXPIRES_IN') ?? 300;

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

  async createDownloadUrl(
    key: string,
    expiresIn = this.urlExpiresIn,
    downloadFilename?: string,
  ): Promise<string> {
    this.assertConfigured();
    this.assertValidKey(key);

    if (!Number.isInteger(expiresIn) || expiresIn < 1 || expiresIn > 604800) {
      throw new InternalServerErrorException(
        'The requested download URL expiry is invalid.',
      );
    }

    try {
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ...(downloadFilename
          ? {
              ResponseContentDisposition: `attachment; filename="download"; filename*=UTF-8''${encodeURIComponent(downloadFilename)}`,
            }
          : {}),
      });

      return await getSignedUrl(this.client, command, { expiresIn });
    } catch {
      throw new ServiceUnavailableException(
        'A download URL could not be generated.',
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
    if (!key || !key.trim() || key.startsWith('/')) {
      throw new InternalServerErrorException(
        'A valid object storage key is required.',
      );
    }
  }

  onModuleDestroy(): void {
    this.client.destroy();
  }
}
