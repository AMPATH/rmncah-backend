import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { AuthorizationModule } from '../rbac/authorization/authorization.module.js';
import { User } from '../users/entities/user.entity.js';

import { AuditLog } from './audit-log.entity.js';
import { AuditController } from './audit.controller.js';
import { AuditService } from './audit.service.js';

/**
 * Global so any module (auth, MPDSR, EmONC, reporting...) can inject
 * AuditService without importing this module.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([AuditLog, User]), AuthorizationModule],
  controllers: [AuditController],
  providers: [AuditService, JwtAuthGuard],
  exports: [AuditService],
})
export class AuditModule {}
