import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthorizationModule } from '../../shared/rbac/authorization/authorization.module.js';

import { CommunityUnit } from './entities/community-unit.entity.js';
import { Facility } from '../../facilities/entities/facility.entity.js';
import { UserOrganizationAssignment } from '../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';

import { CommunityUnitsController } from './community-units.controller.js';
import { CommunityUnitsService } from './community-units.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([CommunityUnit, Facility, UserOrganizationAssignment]),
    AuthorizationModule,
  ],
  controllers: [CommunityUnitsController],
  providers: [CommunityUnitsService],
  exports: [CommunityUnitsService],
})
export class CommunityUnitsModule {}
