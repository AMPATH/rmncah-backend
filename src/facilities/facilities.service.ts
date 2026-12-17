import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';

import { Facility } from './entities/facility.entity.js';
import { SubCounty } from '../locations/sub-counties/entities/sub-county.entity.js';
import { CommunityUnit } from '../locations/community-units/entities/community-unit.entity.js';
import { UserOrganizationAssignment } from '../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';
import { OrganizationLevel } from '../shared/user-organization-assignments/enum/organization-level.enum.js';

import { CreateFacilityDto } from './dto/create-facility.dto.js';
import { UpdateFacilityDto } from './dto/update-facility.dto.js';
import { ListFacilitiesQueryDto } from './dto/list-facilities-query.dto.js';

@Injectable()
export class FacilitiesService {
  constructor(
    @InjectRepository(Facility)
    private readonly facilityRepository: Repository<Facility>,

    @InjectRepository(SubCounty)
    private readonly subCountyRepository: Repository<SubCounty>,

    @InjectRepository(CommunityUnit)
    private readonly communityUnitRepository: Repository<CommunityUnit>,

    @InjectRepository(UserOrganizationAssignment)
    private readonly assignmentRepository: Repository<UserOrganizationAssignment>,

    private readonly dataSource: DataSource,
  ) {}

  // Check MySQL duplicate-entry errors.
  private isUniqueConstraintError(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) {
      return false;
    }

    const dbError = error as {
      code?: string;
      errno?: number;
      driverError?: {
        code?: string;
        errno?: number;
      };
    };

    return (
      dbError.code === 'ER_DUP_ENTRY' ||
      dbError.errno === 1062 ||
      dbError.driverError?.code === 'ER_DUP_ENTRY' ||
      dbError.driverError?.errno === 1062
    );
  }

  // CREATE FACILITY
  async create(createFacilityDto: CreateFacilityDto) {
    const { subCountyId, name, mflCode, level, type, ownership, isActive } =
      createFacilityDto;

    const normalizedName = name.trim();
    const normalizedMflCode = mflCode.trim();

    if (!normalizedName || !normalizedMflCode) {
      throw new BadRequestException(
        'Facility name and MFL code cannot be empty',
      );
    }

    // Verify that the sub-county exists.
    const subCounty = await this.subCountyRepository.findOne({
      where: { id: subCountyId },
    });

    if (!subCounty) {
      throw new NotFoundException(
        `Sub-county with ID ${subCountyId} not found`,
      );
    }

    // Check for an existing MFL code.
    const existingFacility = await this.facilityRepository.findOne({
      where: { mflCode: normalizedMflCode },
    });

    if (existingFacility) {
      throw new ConflictException(
        `A facility with MFL code ${normalizedMflCode} already exists`,
      );
    }

    const facility = this.facilityRepository.create({
      subCountyId,
      name: normalizedName,
      mflCode: normalizedMflCode,
      level,
      type: type ?? null,
      ownership: ownership ?? null,
      isActive: isActive ?? true,
    });

    try {
      return await this.facilityRepository.save(facility);
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          `A facility with MFL code ${normalizedMflCode} already exists`,
        );
      }

      throw error;
    }
  }

  // LIST FACILITIES
  async findAll(
    query: ListFacilitiesQueryDto,
    scope?: { facilityId?: string },
  ) {
    const page = Math.max(Number(query.page) || 1, 1);

    const limit = Math.min(Math.max(Number(query.limit) || 10, 1), 100);

    // Allowed sorting columns.
    const allowedSortFields = [
      'name',
      'mflCode',
      'level',
      'type',
      'ownership',
      'isActive',
      'createdAt',
      'updatedAt',
    ];

    const sortBy = query.sortBy ?? 'createdAt';

    if (!allowedSortFields.includes(sortBy)) {
      throw new BadRequestException(
        `Invalid sort field. Allowed fields: ${allowedSortFields.join(', ')}`,
      );
    }

    const sortOrder = query.sortOrder?.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

    const queryBuilder = this.facilityRepository
      .createQueryBuilder('facility')
      .leftJoinAndSelect('facility.subCounty', 'subCounty')
      .leftJoinAndSelect('subCounty.county', 'county');

    // Search by facility name or MFL code.
    if (query.search?.trim()) {
      queryBuilder.andWhere(
        `(
          LOWER(facility.name) LIKE LOWER(:search)
          OR LOWER(facility.mflCode) LIKE LOWER(:search)
        )`,
        {
          search: `%${query.search.trim()}%`,
        },
      );
    }

    // Filter by county through the facility's sub-county.
    if (query.countyId) {
      queryBuilder.andWhere('subCounty.countyId = :countyId', {
        countyId: query.countyId,
      });
    }

    // Filter by sub-county.
    if (query.subCountyId) {
      queryBuilder.andWhere('facility.subCountyId = :subCountyId', {
        subCountyId: query.subCountyId,
      });
    }

    // Additional server-enforced scope for operational programme lookups.
    if (scope?.facilityId) {
      queryBuilder.andWhere('facility.id = :scopeFacilityId', {
        scopeFacilityId: scope.facilityId,
      });
    }

    // Preserve the existing active-only default unless an explicit
    // status filter is supplied. The new status filter takes precedence
    // over the legacy isActive query parameter.
    if (query.status === 'active') {
      queryBuilder.andWhere('facility.isActive = :facilityIsActive', {
        facilityIsActive: true,
      });
    } else if (query.status === 'inactive') {
      queryBuilder.andWhere('facility.isActive = :facilityIsActive', {
        facilityIsActive: false,
      });
    } else if (query.status !== 'all') {
      queryBuilder.andWhere('facility.isActive = :facilityIsActive', {
        facilityIsActive:
          query.isActive === undefined ? true : query.isActive === 'true',
      });
    }

    // Filter by facility level.
    if (query.level) {
      queryBuilder.andWhere('facility.level = :level', {
        level: query.level,
      });
    }

    // Filter by facility type.
    if (query.type) {
      queryBuilder.andWhere('facility.type = :type', {
        type: query.type,
      });
    }

    // Filter by ownership.
    if (query.ownership) {
      queryBuilder.andWhere('facility.ownership = :ownership', {
        ownership: query.ownership,
      });
    }

    queryBuilder
      .orderBy(`facility.${sortBy}`, sortOrder)
      .skip((page - 1) * limit)
      .take(limit);

    const [data, total] = await queryBuilder.getManyAndCount();

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  // MPDSR operational facility lookup.
  async findAllForMpdsr(
    query: ListFacilitiesQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    return this.findAllForOperationalModule(query, userId, assignmentId);
  }

  // EmONC operational facility lookup. EmONC does not expose community units.
  async findAllForEmonc(
    query: ListFacilitiesQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    return this.findAllForOperationalModule(
      query,
      userId,
      assignmentId,
      true,
    );
  }

  // Shared assignment validation and database-level facility scoping.
  private async findAllForOperationalModule(
    query: ListFacilitiesQueryDto,
    userId: string,
    assignmentId: string,
    allowCountySubCountyFilter = false,
  ) {
    const assignment = await this.assignmentRepository.findOne({
      where: {
        id: assignmentId,
        userId,
        endDate: IsNull(),
      },
    });

    if (!assignment) {
      throw new ForbiddenException(
        'The selected organization assignment is invalid or inactive',
      );
    }

    // Operational lookups only expose active facilities.
    const scopedQuery: ListFacilitiesQueryDto = {
      ...query,
      status: 'active',
    };

    let facilityId: string | undefined;

    switch (assignment.level) {
      case OrganizationLevel.COUNTY:
        if (!assignment.countyId) {
          throw new ForbiddenException('Invalid county assignment');
        }

        // The assigned county always limits the lookup. EmONC may further
        // narrow the results to a sub-county within that county.
        scopedQuery.countyId = assignment.countyId;

        if (allowCountySubCountyFilter && query.subCountyId) {
          const subCounty = await this.subCountyRepository.findOne({
            where: {
              id: query.subCountyId,
              countyId: assignment.countyId,
            },
          });

          if (!subCounty) {
            throw new ForbiddenException(
              'The requested sub-county is outside your assigned county',
            );
          }

          scopedQuery.subCountyId = subCounty.id;
        } else {
          scopedQuery.subCountyId = undefined;
        }
        break;

      case OrganizationLevel.SUB_COUNTY:
        if (!assignment.subCountyId) {
          throw new ForbiddenException('Invalid sub-county assignment');
        }

        // The assignment's sub-county always takes precedence over request filters.
        scopedQuery.countyId = undefined;
        scopedQuery.subCountyId = assignment.subCountyId;
        break;

      case OrganizationLevel.FACILITY:
        if (!assignment.facilityId) {
          throw new ForbiddenException('Invalid facility assignment');
        }

        facilityId = assignment.facilityId;
        scopedQuery.countyId = undefined;
        scopedQuery.subCountyId = undefined;
        break;

      case OrganizationLevel.COMMUNITY: {
        if (!assignment.communityUnitId) {
          throw new ForbiddenException('Invalid community assignment');
        }

        const communityUnit = await this.communityUnitRepository.findOne({
          where: { id: assignment.communityUnitId },
        });

        if (!communityUnit) {
          throw new ForbiddenException(
            'The assigned community unit is no longer available',
          );
        }

        // A community assignment can see its parent facility only.
        facilityId = communityUnit.facilityId;
        scopedQuery.countyId = undefined;
        scopedQuery.subCountyId = undefined;
        break;
      }

      default:
        throw new ForbiddenException(
          'Unsupported organization assignment level',
        );
    }

    return this.findAll(scopedQuery, { facilityId });
  }

  // GET ONE FACILITY
  async findOne(id: string) {
    const facility = await this.facilityRepository
      .createQueryBuilder('facility')
      .leftJoinAndSelect('facility.subCounty', 'subCounty')
      .leftJoinAndSelect('subCounty.county', 'county')
      .where('facility.id = :id', { id })
      .getOne();

    if (!facility) {
      throw new NotFoundException(`Facility with ID ${id} not found`);
    }

    return facility;
  }

  // UPDATE FACILITY
  async update(id: string, updateFacilityDto: UpdateFacilityDto) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const facilityRepository = manager.getRepository(Facility);
        const subCountyRepository = manager.getRepository(SubCounty);

        // Serialize updates with imports and facility lifecycle operations.
        const facility = await facilityRepository.findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!facility) {
          throw new NotFoundException(`Facility with ID ${id} not found`);
        }

        const {
          subCountyId,
          name,
          mflCode,
          level,
          type,
          ownership,
          isActive,
        } = updateFacilityDto;

        if (
          subCountyId !== undefined &&
          subCountyId !== facility.subCountyId
        ) {
          const subCounty = await subCountyRepository.findOne({
            where: { id: subCountyId },
          });

          if (!subCounty) {
            throw new NotFoundException(
              `Sub-county with ID ${subCountyId} not found`,
            );
          }

          facility.subCountyId = subCountyId;
        }

        if (name !== undefined) {
          const normalizedName = name.trim();

          if (!normalizedName) {
            throw new BadRequestException('Facility name cannot be empty');
          }

          facility.name = normalizedName;
        }

        if (mflCode !== undefined) {
          const normalizedMflCode = mflCode.trim();

          if (!normalizedMflCode) {
            throw new BadRequestException('MFL code cannot be empty');
          }

          if (normalizedMflCode !== facility.mflCode) {
            const existingFacility = await facilityRepository.findOne({
              where: { mflCode: normalizedMflCode },
            });

            if (existingFacility) {
              throw new ConflictException(
                `A facility with MFL code ${normalizedMflCode} already exists`,
              );
            }

            facility.mflCode = normalizedMflCode;
          }
        }

        if (level !== undefined) {
          facility.level = level;
        }

        if (type !== undefined) {
          facility.type = type;
        }

        if (ownership !== undefined) {
          facility.ownership = ownership;
        }

        // Status changes must use the dedicated lifecycle endpoints.
        if (isActive !== undefined) {
          throw new BadRequestException(
            'Change facility status using the dedicated activate or deactivate endpoint',
          );
        }

        return facilityRepository.save(facility);
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'A facility with this MFL code already exists',
        );
      }

      throw error;
    }
  }

  // Show the impact of deactivating a facility without changing any data.
  async getDeactivationImpact(id: string) {
    const facility = await this.findOne(id);

    const [activeCommunityUnits, totalCommunityUnits] = await Promise.all([
      this.communityUnitRepository.count({
        where: { facilityId: id, isActive: true },
      }),
      this.communityUnitRepository.count({
        where: { facilityId: id },
      }),
    ]);

    return {
      facility: {
        id: facility.id,
        name: facility.name,
        mflCode: facility.mflCode,
        isActive: facility.isActive,
      },
      activeCommunityUnits,
      inactiveCommunityUnits: totalCommunityUnits - activeCommunityUnits,
      totalCommunityUnits,
      requiresConfirmation: activeCommunityUnits > 0,
      communityUnitsWillRemainUnchanged: true,
    };
  }

  // Deactivate only the facility. Community Unit statuses are not changed.
  // The parent row lock serializes this operation with Community Unit creation
  // and reassignment, which acquire the same lock before writing.
  async deactivate(id: string, confirm = false) {
    return this.dataSource.transaction(async (manager) => {
      const facilityRepository = manager.getRepository(Facility);
      const communityUnitRepository = manager.getRepository(CommunityUnit);

      const facility = await facilityRepository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!facility) {
        throw new NotFoundException(`Facility with ID ${id} not found`);
      }

      const [activeCommunityUnits, totalCommunityUnits] = await Promise.all([
        communityUnitRepository.count({
          where: { facilityId: id, isActive: true },
        }),
        communityUnitRepository.count({
          where: { facilityId: id },
        }),
      ]);

      const impact = {
        facility: {
          id: facility.id,
          name: facility.name,
          mflCode: facility.mflCode,
          isActive: facility.isActive,
        },
        activeCommunityUnits,
        inactiveCommunityUnits: totalCommunityUnits - activeCommunityUnits,
        totalCommunityUnits,
        requiresConfirmation: activeCommunityUnits > 0,
        communityUnitsWillRemainUnchanged: true,
      };

      if (!facility.isActive) {
        return {
          message: 'Facility is already inactive',
          ...impact,
        };
      }

      if (impact.requiresConfirmation && confirm !== true) {
        throw new BadRequestException({
          message:
            'This facility has active Community Units. Review the deactivation impact and confirm before proceeding.',
          impact,
        });
      }

      facility.isActive = false;
      await facilityRepository.save(facility);

      return {
        message: 'Facility deactivated successfully',
        ...impact,
        facility: {
          ...impact.facility,
          isActive: false,
        },
      };
    });
  }

  // Reactivate a facility without changing its Community Unit statuses.
  async activate(id: string) {
    return this.dataSource.transaction(async (manager) => {
      const facilityRepository = manager.getRepository(Facility);

      const facility = await facilityRepository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!facility) {
        throw new NotFoundException(`Facility with ID ${id} not found`);
      }

      if (facility.isActive) {
        return {
          message: 'Facility is already active',
          facility,
        };
      }

      facility.isActive = true;

      return {
        message: 'Facility activated successfully',
        facility: await facilityRepository.save(facility),
      };
    });
  }

}
