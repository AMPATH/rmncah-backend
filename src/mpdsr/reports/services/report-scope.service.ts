import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Brackets, DataSource, SelectQueryBuilder } from 'typeorm';

import { Case } from '../../cases/entities/case.entity.js';
import { UserOrganizationAssignment } from '../../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';
import { OrganizationLevel } from '../../../shared/user-organization-assignments/enum/organization-level.enum.js';
import { AccountStatus } from '../../../shared/users/enum/users.enum.js';
import { Facility } from '../../../facilities/entities/facility.entity.js';

@Injectable()
export class ReportScopeService {
  constructor(private readonly dataSource: DataSource) {}

  async getActiveAssignment(
    userId: string,
    assignmentId: string,
  ): Promise<UserOrganizationAssignment> {
    if (!userId || !assignmentId) {
      throw new BadRequestException(
        'User ID and organization assignment ID are required.',
      );
    }

    const assignment = await this.dataSource
      .getRepository(UserOrganizationAssignment)
      .createQueryBuilder('assignment')
      .innerJoinAndSelect('assignment.user', 'user')
      .where('assignment.id = :assignmentId', { assignmentId })
      .andWhere('assignment.userId = :userId', { userId })
      .andWhere('assignment.endDate IS NULL')
      .andWhere('user.status = :activeStatus', {
        activeStatus: AccountStatus.ACTIVE,
      })
      .andWhere('user.deletedAt IS NULL')
      .getOne();

    if (!assignment) {
      throw new NotFoundException(
        'Active organization assignment was not found.',
      );
    }

    if (new Date(assignment.startDate).getTime() > Date.now()) {
      throw new BadRequestException(
        'This organization assignment is not yet effective.',
      );
    }

    return assignment;
  }

  private async getScopedFacilityIds(
    assignment: UserOrganizationAssignment,
  ): Promise<string[]> {
    const facilities = this.dataSource.getRepository(Facility);

    switch (assignment.level) {
      case OrganizationLevel.COMMUNITY:
        return [];

      case OrganizationLevel.FACILITY: {
        if (!assignment.facilityId) return [];

        const facility = await facilities.findOne({
          where: { id: assignment.facilityId },
          select: { id: true },
        });

        return facility ? [facility.id] : [];
      }

      case OrganizationLevel.SUB_COUNTY: {
        if (!assignment.subCountyId) return [];

        const rows = await facilities.find({
          where: {
            subCountyId: assignment.subCountyId,
          },
          select: { id: true },
        });

        return rows.map((facility) => facility.id);
      }

      case OrganizationLevel.COUNTY: {
        if (!assignment.countyId) return [];

        const rows = await facilities
          .createQueryBuilder('facility')
          .innerJoin('facility.subCounty', 'subCounty')
          .where('subCounty.countyId = :countyId', {
            countyId: assignment.countyId,
          })
          .select('facility.id', 'facilityId')
          .getRawMany<{ facilityId: string }>();

        return rows.map((row) => row.facilityId);
      }

      default:
        throw new BadRequestException('Unsupported organization level.');
    }
  }

  async applyAssignmentScope(
    queryBuilder: SelectQueryBuilder<Case>,
    assignment: UserOrganizationAssignment,
  ): Promise<void> {
    if (assignment.level === OrganizationLevel.COMMUNITY) {
      if (!assignment.communityUnitId) {
        queryBuilder.andWhere('1 = 0');
        return;
      }

      queryBuilder.andWhere(
        'case.communityUnitId = :scopeCommunityUnitId',
        { scopeCommunityUnitId: assignment.communityUnitId },
      );
      return;
    }

    const facilityIds = await this.getScopedFacilityIds(assignment);

    if (facilityIds.length === 0) {
      queryBuilder.andWhere('1 = 0');
      return;
    }

    queryBuilder
      .leftJoin('case.communityUnit', 'scopeCommunityUnit')
      .leftJoin(
        'scopeCommunityUnit.facility',
        'scopeCommunityFacility',
      )
      .andWhere(
        new Brackets((scope) => {
          scope
            .where('case.facilityId IN (:...scopeFacilityIds)')
            .orWhere('case.responsibleFacilityId IN (:...scopeFacilityIds)')
            .orWhere('scopeCommunityFacility.id IN (:...scopeFacilityIds)');
        }),
      );

    queryBuilder.setParameter('scopeFacilityIds', facilityIds);
  }
}
