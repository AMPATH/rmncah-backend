import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';

import { Public } from '../auth/decorators/public.decorator.js';
import { FileStorageService } from '../shared/file-storage/file-storage.service.js';

@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly dataSource: DataSource,
    private readonly fileStorage: FileStorageService,
  ) {}

  /**
   * Liveness check.
   * Confirms that the NestJS HTTP server is responding.
   */
  @Get()
  checkLiveness() {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Readiness check.
   * Confirms that the application can communicate with its
   * required database and object storage dependencies.
   */
  @Get('ready')
  async checkReadiness() {
    const [databaseAvailable, storageAvailable] = await Promise.all([
      this.dataSource
        .query('SELECT 1')
        .then(() => true)
        .catch(() => false),

      this.fileStorage
        .list({ maxKeys: 1 })
        .then(() => true)
        .catch(() => false),
    ]);

    const checks = {
      database: databaseAvailable ? 'up' : 'down',
      storage: storageAvailable ? 'up' : 'down',
    };

    if (!databaseAvailable || !storageAvailable) {
      throw new ServiceUnavailableException({
        status: 'error',
        checks,
        timestamp: new Date().toISOString(),
      });
    }

    return {
      status: 'ok',
      checks,
      timestamp: new Date().toISOString(),
    };
  }
}
