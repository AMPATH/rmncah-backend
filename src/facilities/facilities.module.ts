import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthorizationModule } from '../shared/rbac/authorization/authorization.module.js';

import { Facility } from './entities/facility.entity.js';
import { SubCounty } from '../locations/sub-counties/entities/sub-county.entity.js';
import { CommunityUnit } from '../locations/community-units/entities/community-unit.entity.js';
import { UserOrganizationAssignment } from '../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';

import { FacilitiesController } from './facilities.controller.js';
import { FacilitiesService } from './facilities.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Facility, SubCounty, CommunityUnit, UserOrganizationAssignment]),
    AuthorizationModule,
  ],
  controllers: [FacilitiesController],
  providers: [FacilitiesService],
  exports: [FacilitiesService],
})
export class FacilitiesModule {}
