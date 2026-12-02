import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';

import { User } from '../../users/entities/user.entity.js';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { RbacAuditLog } from './rbac-audit-log.entity.js';
import { RbacAuditController } from './rbac-audit.controller.js';
import { RbacAuditService } from './rbac-audit.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([RbacAuditLog, User]),
    AuthorizationModule,
  ],
  controllers: [RbacAuditController],
  providers: [RbacAuditService, JwtAuthGuard],
  exports: [RbacAuditService],
})
export class RbacAuditModule {}
