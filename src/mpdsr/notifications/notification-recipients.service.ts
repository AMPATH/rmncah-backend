import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { AccountStatus } from '../../shared/users/enum/users.enum.js';
import { OrganizationLevel } from '../../shared/user-organization-assignments/enum/organization-level.enum.js';

@Injectable()
export class NotificationRecipientsService {
  constructor(
    @InjectRepository(UserRoleAssignment)
    private readonly userRoleAssignmentRepository: Repository<UserRoleAssignment>,
  ) {}

  /** Active holders of any of the given roles at a facility. */
  async findFacilityRoleHolders(
    facilityId: string,
    roleCodes: string[],
    now: Date = new Date(),
  ): Promise<UserRoleAssignment[]> {
    return this.userRoleAssignmentRepository
      .createQueryBuilder('userRoleAssignment')
      .innerJoinAndSelect('userRoleAssignment.user', 'user')
      .innerJoinAndSelect(
        'userRoleAssignment.organizationAssignment',
        'organizationAssignment',
      )
      .innerJoinAndSelect('userRoleAssignment.role', 'role')
      .where('role.code IN (:...roleCodes)', { roleCodes })
      .andWhere('role.isActive = :roleActive', { roleActive: true })
      .andWhere('user.status = :activeStatus', {
        activeStatus: AccountStatus.ACTIVE,
      })
      .andWhere('user.deletedAt IS NULL')
      .andWhere('userRoleAssignment.revokedAt IS NULL')
      .andWhere(
        '(userRoleAssignment.expiresAt IS NULL OR userRoleAssignment.expiresAt > :now)',
        { now },
      )
      .andWhere('organizationAssignment.level = :level', {
        level: OrganizationLevel.FACILITY,
      })
      .andWhere('organizationAssignment.facilityId = :facilityId', {
        facilityId,
      })
      .andWhere('organizationAssignment.endDate IS NULL')
      .andWhere('organizationAssignment.startDate <= :now', { now })
      .orderBy('user.lastName', 'ASC')
      .addOrderBy('user.firstName', 'ASC')
      .getMany();
  }

  /** Active holders of the given roles, independent of organization scope. */
  async findActiveRoleHolders(
    roleCodes: string[],
    now: Date = new Date(),
  ): Promise<UserRoleAssignment[]> {
    if (roleCodes.length === 0) return [];

    return this.userRoleAssignmentRepository
      .createQueryBuilder('userRoleAssignment')
      .innerJoinAndSelect('userRoleAssignment.user', 'user')
      .innerJoinAndSelect('userRoleAssignment.role', 'role')
      .where('role.code IN (:...roleCodes)', { roleCodes })
      .andWhere('role.isActive = :roleActive', { roleActive: true })
      .andWhere('user.status = :activeStatus', {
        activeStatus: AccountStatus.ACTIVE,
      })
      .andWhere('user.deletedAt IS NULL')
      .andWhere('userRoleAssignment.organizationAssignmentId IS NULL')
      .andWhere('userRoleAssignment.revokedAt IS NULL')
      .andWhere(
        '(userRoleAssignment.expiresAt IS NULL OR userRoleAssignment.expiresAt > :now)',
        { now },
      )
      .orderBy('user.lastName', 'ASC')
      .addOrderBy('user.firstName', 'ASC')
      .getMany();
  }

  uniqueUserIds(roleAssignments: UserRoleAssignment[]): string[] {
    return [...new Set(roleAssignments.map((item) => item.userId))];
  }
}
