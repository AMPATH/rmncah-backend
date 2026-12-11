import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import {
  EntityManager,
  QueryFailedError,
  Repository,
} from 'typeorm';

import { SystemModule } from '../rbac/enum/system-module.enum.js';

import { User } from '../users/entities/user.entity.js';
import { AccountStatus } from '../users/enum/users.enum.js';

import { County } from '../../locations/counties/entities/county.entity.js';
import { SubCounty } from '../../locations/sub-counties/entities/sub-county.entity.js';
import { Facility } from '../../facilities/entities/facility.entity.js';
import { CommunityUnit } from '../../locations/community-units/entities/community-unit.entity.js';

import { UserOrganizationAssignment } from './entities/user-organization-assignment.entity.js';
import { UserRoleAssignment } from '../rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { CreateUserOrganizationAssignmentDto } from './dto/create-user-organization-assignment.dto.js';
import { OrganizationLevel } from './enum/organization-level.enum.js';

type OrganizationField =
  | 'countyId'
  | 'subCountyId'
  | 'facilityId'
  | 'communityUnitId';

@Injectable()
export class UserOrganizationAssignmentsService {
  constructor(
    @InjectRepository(UserOrganizationAssignment)
    private readonly assignmentRepository: Repository<UserOrganizationAssignment>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(County)
    private readonly countyRepository: Repository<County>,

    @InjectRepository(SubCounty)
    private readonly subCountyRepository: Repository<SubCounty>,

    @InjectRepository(Facility)
    private readonly facilityRepository: Repository<Facility>,

    @InjectRepository(CommunityUnit)
    private readonly communityUnitRepository: Repository<CommunityUnit>,

    @InjectRepository(UserRoleAssignment)
    private readonly userRoleAssignmentRepository: Repository<UserRoleAssignment>,
  ) {}

  private getOrganizationTarget(
    dto: CreateUserOrganizationAssignmentDto,
  ): {
    field: OrganizationField;
    id: string;
  } {
    const targets: { field: OrganizationField; id?: string }[] = [
      { field: 'countyId', id: dto.countyId },
      { field: 'subCountyId', id: dto.subCountyId },
      { field: 'facilityId', id: dto.facilityId },
      { field: 'communityUnitId', id: dto.communityUnitId },
    ];

    const suppliedTargets = targets.filter((target) => target.id);

    if (suppliedTargets.length !== 1) {
      throw new BadRequestException(
        'Exactly one organization ID must be provided',
      );
    }

    const target = suppliedTargets[0];

    const expectedFields: Record<OrganizationLevel, OrganizationField> = {
      [OrganizationLevel.COUNTY]: 'countyId',
      [OrganizationLevel.SUB_COUNTY]: 'subCountyId',
      [OrganizationLevel.FACILITY]: 'facilityId',
      [OrganizationLevel.COMMUNITY]: 'communityUnitId',
    };

    if (target.field !== expectedFields[dto.level]) {
      throw new BadRequestException(
        'The organization ID does not match the selected organization level',
      );
    }

    return {
      field: target.field,
      id: target.id!,
    };
  }

  private async validateOrganization(
    field: OrganizationField,
    id: string,
    manager?: EntityManager,
  ): Promise<void> {
    const countyRepository = manager
      ? manager.getRepository(County)
      : this.countyRepository;

    const subCountyRepository = manager
      ? manager.getRepository(SubCounty)
      : this.subCountyRepository;

    const facilityRepository = manager
      ? manager.getRepository(Facility)
      : this.facilityRepository;

    const communityUnitRepository = manager
      ? manager.getRepository(CommunityUnit)
      : this.communityUnitRepository;

    let exists = false;

    switch (field) {
      case 'countyId':
        exists = !!(await countyRepository.findOne({
          where: { id },
        }));
        break;

      case 'subCountyId':
        exists = !!(await subCountyRepository.findOne({
          where: { id },
        }));
        break;

      case 'facilityId':
        exists = !!(await facilityRepository.findOne({
          where: { id, isActive: true },
        }));
        break;

      case 'communityUnitId':
        exists = !!(await communityUnitRepository.findOne({
          where: { id, isActive: true },
        }));
        break;
    }

    if (!exists) {
      throw new NotFoundException('Organization not found or inactive');
    }
  }

  /**
   * Create a facility assignment for a MENTOR or MENTEE under a County Mentor RH.
   * The target facility must belong to the County Mentor RH's active county.
   */
  async createForCountyMentorRh(
    dto: CreateUserOrganizationAssignmentDto,
    assignedBy: string,
    actorOrganizationAssignmentId: string,
    manager?: EntityManager,
  ): Promise<UserOrganizationAssignment> {
    const roleAssignmentRepository = manager
      ? manager.getRepository(UserRoleAssignment)
      : this.userRoleAssignmentRepository;

    const facilityRepository = manager
      ? manager.getRepository(Facility)
      : this.facilityRepository;

    if (dto.level !== OrganizationLevel.FACILITY || !dto.facilityId) {
      throw new ForbiddenException(
        'County Mentor RH may create facility-level assignments only',
      );
    }

    if (!actorOrganizationAssignmentId) {
      throw new ForbiddenException(
        'An active county organization assignment is required',
      );
    }

    const now = new Date();

    const actorRoleAssignment = await roleAssignmentRepository
      .createQueryBuilder('roleAssignment')
      .innerJoinAndSelect('roleAssignment.role', 'role')
      .innerJoin('roleAssignment.user', 'actorUser')
      .innerJoinAndSelect(
        'roleAssignment.organizationAssignment',
        'organizationAssignment',
      )
      .where('roleAssignment.userId = :actorId', {
        actorId: assignedBy,
      })
      .andWhere('actorUser.status = :accountStatus', {
        accountStatus: AccountStatus.ACTIVE,
      })
      .andWhere('organizationAssignment.userId = :actorId', {
        actorId: assignedBy,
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
      .andWhere('role.scopeType = :scopeType', {
        scopeType: 'ORGANIZATION',
      })
      .andWhere('role.organizationLevel = :organizationLevel', {
        organizationLevel: OrganizationLevel.COUNTY,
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

    const facility = await facilityRepository.findOne({
      where: {
        id: dto.facilityId,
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
        'You may assign users only to facilities within your assigned county',
      );
    }

    return this.create(dto, assignedBy, manager);
  }

  async create(
    dto: CreateUserOrganizationAssignmentDto,
    assignedBy: string | null = null,
    manager?: EntityManager,
  ): Promise<UserOrganizationAssignment> {
    const userRepository = manager
      ? manager.getRepository(User)
      : this.userRepository;

    const assignmentRepository = manager
      ? manager.getRepository(UserOrganizationAssignment)
      : this.assignmentRepository;

    const user = await userRepository.findOne({
      where: {
        id: dto.userId,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const target = this.getOrganizationTarget(dto);

    await this.validateOrganization(
      target.field,
      target.id,
      manager,
    );

    const existingAssignment = await assignmentRepository
      .createQueryBuilder('assignment')
      .where('assignment.userId = :userId', {
        userId: dto.userId,
      })
      .andWhere(`assignment.${target.field} = :organizationId`, {
        organizationId: target.id,
      })
      .andWhere('assignment.endDate IS NULL')
      .getOne();

    if (existingAssignment) {
      throw new ConflictException(
        'User already has an active assignment to this organization',
      );
    }

    const startDate = dto.startDate
      ? new Date(dto.startDate)
      : new Date(Date.now() - 60_000);

    if (Number.isNaN(startDate.getTime())) {
      throw new BadRequestException('Invalid assignment start date');
    }

    const assignment = assignmentRepository.create({
      userId: dto.userId,
      level: dto.level,
      countyId: target.field === 'countyId' ? target.id : null,
      subCountyId: target.field === 'subCountyId' ? target.id : null,
      facilityId: target.field === 'facilityId' ? target.id : null,
      communityUnitId:
        target.field === 'communityUnitId' ? target.id : null,
      startDate,
      endDate: null,
      assignedBy,
    });

    try {
      return await assignmentRepository.save(assignment);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error as QueryFailedError & {
          driverError?: { code?: string };
        }).driverError?.code === 'ER_DUP_ENTRY'
      ) {
        throw new ConflictException(
          'User already has an active assignment to this organization',
        );
      }

      throw error;
    }
  }

  async findAll(): Promise<UserOrganizationAssignment[]> {
    return this.assignmentRepository.find({
      relations: {
        user: true,
        county: true,
        subCounty: true,
        facility: true,
        communityUnit: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }

  async findByUser(
    userId: string,
  ): Promise<UserOrganizationAssignment[]> {
    const user = await this.userRepository.findOne({
      where: {
        id: userId,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.assignmentRepository.find({
      where: {
        userId,
      },
      relations: {
        county: true,
        subCounty: true,
        facility: true,
        communityUnit: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }

  async findOne(id: string): Promise<UserOrganizationAssignment> {
    const assignment = await this.assignmentRepository.findOne({
      where: {
        id,
      },
      relations: {
        user: true,
        county: true,
        subCounty: true,
        facility: true,
        communityUnit: true,
      },
    });

    if (!assignment) {
      throw new NotFoundException('Organization assignment not found');
    }

    return assignment;
  }

  async end(
    id: string,
    endDate?: string,
  ): Promise<UserOrganizationAssignment> {
    const assignment = await this.findOne(id);

    if (assignment.endDate) {
      throw new ConflictException('This assignment has already ended');
    }

    const effectiveEndDate = endDate
      ? new Date(endDate)
      : new Date();

    if (Number.isNaN(effectiveEndDate.getTime())) {
      throw new BadRequestException('Invalid assignment end date');
    }

    if (effectiveEndDate < assignment.startDate) {
      throw new BadRequestException(
        'Assignment end date cannot be before its start date',
      );
    }

    assignment.endDate = effectiveEndDate;

    return this.assignmentRepository.save(assignment);
  }
}