import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { createObserveModule } from '@nestjs/observe';

import { AppController } from './app.controller.js';
import { HealthController } from './health/health.controller.js';
import { AppService } from './app.service.js';

import { envValidationSchema } from './config/env.validation.js';
import { getDatabaseConfig } from './config/database.config.js';

import { UsersModule } from './shared/users/users.module.js';
import { MpdsrModule } from './mpdsr/mpdsr.module.js';
import { EmoncModule } from './emonc/emonc.module.js';
import { LocationsModule } from './locations/locations.module.js';
import { FacilitiesModule } from './facilities/facilities.module.js';
import { UserLocationsModule } from './shared/users/user-locations/user-locations.module.js';
import { UserOrganizationAssignmentsModule } from './shared/user-organization-assignments/user-organization-assignments.module.js';
import { RbacModule } from './shared/rbac/rbac.module.js';
import { AuthModule } from './auth/auth.module.js';
import { APP_GUARD } from '@nestjs/core';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard.js';
import { EmailModule } from './shared/email/email.module.js';
import { InvitationsModule } from './shared/invitations/invitations.module.js';
import { FileStorageModule } from './shared/file-storage/file-storage.module.js';
import { AuditModule } from './shared/audit/audit.module.js';
import { FacilitiesImportModule } from './facilities-import/facilities-import.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    AuditModule,
    ScheduleModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      validationSchema: envValidationSchema,
    }),

    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: getDatabaseConfig,
    }),

    ObserveModule.forRoot({
      appKey: 'YOUR_APP_KEY',
      appSecret: 'YOUR_APP_SECRET',
      serviceId: 'ramca-backend',
    }),

    // Business domains
    UsersModule,
    MpdsrModule,
    EmoncModule,
    EmailModule,
    InvitationsModule,
    LocationsModule,
    UserLocationsModule,
    FacilitiesModule,
    UserOrganizationAssignmentsModule,
    RbacModule,
    AuthModule,
    FileStorageModule,
    FacilitiesImportModule,
  ],

  controllers: [AppController, HealthController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
})
export class AppModule {}
