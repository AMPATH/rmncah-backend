import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthorizationModule } from '../shared/rbac/authorization/authorization.module.js';

import { County } from '../locations/counties/entities/county.entity.js';
import { SubCounty } from '../locations/sub-counties/entities/sub-county.entity.js';
import { Facility } from '../facilities/entities/facility.entity.js';
import { CommunityUnit } from '../locations/community-units/entities/community-unit.entity.js';
import { FacilitiesImportController } from './facilities-import.controller.js';
import { FacilitiesImportService } from './facilities-import.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([County, SubCounty, Facility, CommunityUnit]),
    AuthorizationModule,
  ],
  controllers: [FacilitiesImportController],
  providers: [FacilitiesImportService],
})
export class FacilitiesImportModule {}
