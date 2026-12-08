
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { DataSource } from 'typeorm';

import { CreateMentorDto } from './dto/create-mentor.dto.js';
import { UpdateMentorDto } from './dto/update-mentor.dto.js';

import { UsersService } from '../../shared/users/users.service.js';
import { InvitationsService } from '../../shared/invitations/invitations.service.js';

import { AuditService } from '../../shared/audit/audit.service.js';
import { AuditAction } from '../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../shared/audit/enums/audit-module.enum.js';

import { User } from '../../shared/users/entities/user.entity.js';
import { UserOrganizationAssignment } from '../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';
import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { Role } from '../../shared/rbac/roles/entities/role.entity.js';
import { Facility } from '../../facilities/entities/facility.entity.js';

import { OrganizationLevel } from '../../shared/user-organization-assignments/enum/organization-level.enum.js';
import { SystemModule } from '../../shared/rbac/enum/system-module.enum.js';

@Injectable()
export class MentorsService {
  constructor(
    private readonly usersService: UsersService,
    private readonly invitationsService: InvitationsService,
    private readonly dataSource: DataSource,

    private readonly audit: AuditService,
  ) {}

  async create(
    createMentorDto: CreateMentorDto,
    createdBy: string,
    actorOrganizationAssignmentId: string,
  ) {
    if (!actorOrganizationAssignmentId) {
      throw new ForbiddenException(
        'An organization assignment ID is required',
      );
    }

    const mentor = await this.dataSource.transaction(async (manager) => {
      const now = new Date();

      // 1. Validate the County Mentor RH actor and county assignment.
      const actorRoleAssignment = await manager
        .getRepository(UserRoleAssignment)
        .createQueryBuilder('roleAssignment')
        .innerJoinAndSelect('roleAssignment.role', 'role')
        .innerJoin('roleAssignment.user', 'actorUser')
        .innerJoinAndSelect(
          'roleAssignment.organizationAssignment',
          'organizationAssignment',
        )
        .where('roleAssignment.userId = :createdBy', { createdBy })
        .andWhere('actorUser.status = :status', {
          status: 'ACTIVE',
        })
        .andWhere('role.code = :roleCode', {
          roleCode: 'COUNTY_MENTOR_RH',
        })
        .andWhere('role.module = :module', {
          module: SystemModule.EMONC,
        })
        .andWhere('role.isActive = :isActive', {
          isActive: true,
        })
        .andWhere(
          'roleAssignment.organizationAssignmentId = :assignmentId',
          { assignmentId: actorOrganizationAssignmentId },
        )
        .andWhere('roleAssignment.revokedAt IS NULL')
        .andWhere(
          '(roleAssignment.expiresAt IS NULL OR roleAssignment.expiresAt > :now)',
          { now },
        )
        .andWhere('organizationAssignment.userId = :createdBy', {
          createdBy,
        })
        .andWhere('organizationAssignment.level = :level', {
          level: OrganizationLevel.COUNTY,
        })
        .andWhere('organizationAssignment.endDate IS NULL')
        .andWhere('organizationAssignment.startDate <= :now', {
          now,
        })
        .getOne();

      const actorCountyId =
        actorRoleAssignment?.organizationAssignment?.countyId;

      if (!actorCountyId) {
        throw new ForbiddenException(
          'An active County Mentor RH county assignment is required',
        );
      }

      // 2. Validate the selected facility.
      const facility = await manager.getRepository(Facility).findOne({
        where: {
          id: createMentorDto.facilityId,
          isActive: true,
        },
        relations: {
          subCounty: true,
        },
      });

      if (!facility || !facility.subCounty) {
        throw new NotFoundException(
          'Active facility or its sub-county not found',
        );
      }

      if (facility.subCounty.countyId !== actorCountyId) {
        throw new ForbiddenException(
          'You may assign mentors only to facilities within your assigned county',
        );
      }

      // 3. Create the pending user inside the transaction.
      const newMentor = await this.usersService.create(
        createMentorDto,
        createdBy,
        manager,
      );

      // 4. Create the facility organization assignment.
      const organizationAssignment = manager
        .getRepository(UserOrganizationAssignment)
        .create({
          userId: newMentor.id,
          level: OrganizationLevel.FACILITY,
          facilityId: facility.id,
          countyId: null,
          subCountyId: null,
          communityUnitId: null,
          startDate: now,
          endDate: null,
          assignedBy: createdBy,
        });

      const savedOrganizationAssignment = await manager
        .getRepository(UserOrganizationAssignment)
        .save(organizationAssignment);

      // 5. Find the active EMONC MENTOR role.
      const mentorRole = await manager.getRepository(Role).findOne({
        where: {
          code: 'MENTOR',
          module: SystemModule.EMONC,
          isActive: true,
        },
      });

      if (!mentorRole) {
        throw new NotFoundException(
          'Active EMONC MENTOR role not found',
        );
      }

      // 6. Assign the MENTOR role at facility scope.
      const roleAssignment = manager
        .getRepository(UserRoleAssignment)
        .create({
          userId: newMentor.id,
          roleId: mentorRole.id,
          organizationAssignmentId: savedOrganizationAssignment.id,
          assignedBy: createdBy,
          assignedAt: now,
          expiresAt: null,
          revokedAt: null,
          revokedBy: null,
        });

      await manager
        .getRepository(UserRoleAssignment)
        .save(roleAssignment);

      await this.audit.record(
        {
          module: AuditModule.EMONC,
          action: AuditAction.CREATED,
          actorUserId: createdBy,
          entityType: 'MENTOR',
          entityId: newMentor.id,
          description: 'EMONC mentor account created',
          afterValues: {
            facilityId: facility.id,
            roleId: mentorRole.id,
          },
        },
        manager,
      );

      return newMentor;
    });

    // 7. Send the shared invitation after the transaction commits.
    await this.invitationsService.issueInvitation(
      mentor.id,
      createdBy,
    );

    return {
      message: 'Mentor created and invitation sent successfully',
      mentor,
    };
  }

  async findAll(): Promise<User[]> {
    return this.usersService.findAll();
  }

  async findOne(id: string): Promise<User> {
    const mentor = await this.usersService.findOne(id);

    if (!mentor) {
      throw new NotFoundException('Mentor not found');
    }

    return mentor;
  }

  async update(
    id: string,
    updateMentorDto: UpdateMentorDto,
    actorUserId?: string | null,
  ): Promise<User> {
    return this.usersService.update(id, updateMentorDto, actorUserId);
  }

  async deactivate(
    id: string,
    deactivatedBy: string,
  ): Promise<void> {
    const mentor = await this.usersService.findOne(id);

    if (!mentor) {
      throw new NotFoundException('Mentor not found');
    }

    await this.usersService.deactivate(id, deactivatedBy);
  }
}
