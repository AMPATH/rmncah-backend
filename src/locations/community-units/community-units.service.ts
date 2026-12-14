import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';

import { CommunityUnit } from './entities/community-unit.entity.js';

import { CreateCommunityUnitDto } from './dto/create-community-unit.dto.js';
import { UpdateCommunityUnitDto } from './dto/update-community-unit.dto.js';
import { ListCommunityUnitsQueryDto } from './dto/list-community-units-query.dto.js';
import { Facility } from '../../facilities/entities/facility.entity.js';
import { UserOrganizationAssignment } from '../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';
import { OrganizationLevel } from '../../shared/user-organization-assignments/enum/organization-level.enum.js';

@Injectable()
export class CommunityUnitsService {
  constructor(
    @InjectRepository(CommunityUnit)
    private readonly communityUnitRepository: Repository<CommunityUnit>,

    @InjectRepository(UserOrganizationAssignment)
    private readonly assignmentRepository: Repository<UserOrganizationAssignment>,

    private readonly dataSource: DataSource,
  ) {}

  // Detect MySQL duplicate-entry errors.
  private isDuplicateEntryError(error: unknown): boolean {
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

    const driverError = dbError.driverError ?? dbError;

    return driverError.code === 'ER_DUP_ENTRY' || driverError.errno === 1062;
  }

  // CREATE COMMUNITY UNIT
  // Lock the parent facility before checking its status and inserting the unit.
  async create(dto: CreateCommunityUnitDto) {
    const name = dto.name.trim();
    const code = dto.code?.trim() || null;

    if (!name) {
      throw new BadRequestException('Community Unit name cannot be empty');
    }

    try {
      return await this.dataSource.transaction(async (manager) => {
        const facilityRepository = manager.getRepository(Facility);
        const communityUnitRepository = manager.getRepository(CommunityUnit);

        const facility = await facilityRepository.findOne({
          where: { id: dto.facilityId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!facility || !facility.isActive) {
          throw new NotFoundException('Facility not found or is inactive');
        }

        const existingUnit = await communityUnitRepository.findOne({
          where: {
            facilityId: facility.id,
            name,
          },
        });

        if (existingUnit) {
          throw new ConflictException(
            `Community Unit "${name}" already exists under this facility`,
          );
        }

        const communityUnit = communityUnitRepository.create({
          facilityId: facility.id,
          name,
          code,
          isActive: true,
        });

        return communityUnitRepository.save(communityUnit);
      });
    } catch (error) {
      if (this.isDuplicateEntryError(error)) {
        throw new ConflictException(
          `Community Unit "${name}" already exists under this facility`,
        );
      }

      throw error;
    }
  }

  // LIST COMMUNITY UNITS
  async findAll(
    query: ListCommunityUnitsQueryDto,
    scope?: { communityUnitId?: string },
  ) {
    const page = Math.max(Number(query.page) || 1, 1);

    const limit = Math.min(Math.max(Number(query.limit) || 10, 1), 100);

    const allowedSortFields = [
      'name',
      'code',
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

    const queryBuilder = this.communityUnitRepository
      .createQueryBuilder('communityUnit')
      .leftJoinAndSelect('communityUnit.facility', 'facility')
      .leftJoinAndSelect('facility.subCounty', 'subCounty')
      .leftJoinAndSelect('subCounty.county', 'county');

    // Search by Community Unit name or code.
    if (query.search?.trim()) {
      queryBuilder.andWhere(
        `(
          LOWER(communityUnit.name) LIKE LOWER(:search)
          OR LOWER(communityUnit.code) LIKE LOWER(:search)
        )`,
        {
          search: `%${query.search.trim()}%`,
        },
      );
    }

    // Filter by county through Facility -> SubCounty.
    if (query.countyId) {
      queryBuilder.andWhere('county.id = :countyId', {
        countyId: query.countyId,
      });
    }

    // Filter by sub-county through Facility -> SubCounty.
    if (query.subCountyId) {
      queryBuilder.andWhere('subCounty.id = :subCountyId', {
        subCountyId: query.subCountyId,
      });
    }

    // Filter by facility.
    if (query.facilityId) {
      queryBuilder.andWhere('communityUnit.facilityId = :facilityId', {
        facilityId: query.facilityId,
      });
    }

    // Additional server-enforced scope for operational programme lookups.
    if (scope?.communityUnitId) {
      queryBuilder.andWhere('communityUnit.id = :scopeCommunityUnitId', {
        scopeCommunityUnitId: scope.communityUnitId,
      });
    }

    // Operational programme lookups must exclude units under inactive facilities.
    if (scope) {
      queryBuilder.andWhere('facility.isActive = :scopeFacilityIsActive', {
        scopeFacilityIsActive: true,
      });
    }

    // An explicit status filter is intended for administration and
    // therefore includes Community Units under inactive facilities too.
    // Without it, preserve the existing operational default.
    if (query.status === 'active') {
      queryBuilder.andWhere('communityUnit.isActive = :unitIsActive', {
        unitIsActive: true,
      });
    } else if (query.status === 'inactive') {
      queryBuilder.andWhere('communityUnit.isActive = :unitIsActive', {
        unitIsActive: false,
      });
    } else if (query.status !== 'all') {
      queryBuilder.andWhere('communityUnit.isActive = :unitIsActive', {
        unitIsActive:
          query.isActive === undefined ? true : query.isActive === 'true',
      });

      queryBuilder.andWhere('facility.isActive = :facilityIsActive', {
        facilityIsActive: true,
      });
    }

    queryBuilder
      .orderBy(`communityUnit.${sortBy}`, sortOrder)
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

  // LIST COMMUNITY UNITS WITH THE AUTHENTICATED USER'S MPDSR ASSIGNMENT SCOPE
  async findAllForMpdsr(
    query: ListCommunityUnitsQueryDto,
    userId: string,
    assignmentId: string,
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

    // Operational lookups expose active units under active facilities only.
    const scopedQuery: ListCommunityUnitsQueryDto = {
      ...query,
      status: 'active',
    };

    let communityUnitId: string | undefined;

    switch (assignment.level) {
      case OrganizationLevel.COUNTY:
        if (!assignment.countyId) {
          throw new ForbiddenException('Invalid county assignment');
        }

        scopedQuery.countyId = assignment.countyId;
        scopedQuery.subCountyId = undefined;
        break;

      case OrganizationLevel.SUB_COUNTY:
        if (!assignment.subCountyId) {
          throw new ForbiddenException('Invalid sub-county assignment');
        }

        scopedQuery.countyId = undefined;
        scopedQuery.subCountyId = assignment.subCountyId;
        break;

      case OrganizationLevel.FACILITY:
        if (!assignment.facilityId) {
          throw new ForbiddenException('Invalid facility assignment');
        }

        scopedQuery.facilityId = assignment.facilityId;
        scopedQuery.countyId = undefined;
        scopedQuery.subCountyId = undefined;
        break;

      case OrganizationLevel.COMMUNITY: {
        if (!assignment.communityUnitId) {
          throw new ForbiddenException('Invalid community assignment');
        }

        const assignedUnit = await this.communityUnitRepository.findOne({
          where: {
            id: assignment.communityUnitId,
            isActive: true,
          },
        });

        if (!assignedUnit) {
          throw new ForbiddenException(
            'The assigned community unit is no longer available',
          );
        }

        // Community assignments can access their exact unit, not siblings.
        communityUnitId = assignedUnit.id;
        scopedQuery.countyId = undefined;
        scopedQuery.subCountyId = undefined;
        scopedQuery.facilityId = undefined;
        break;
      }

      default:
        throw new ForbiddenException(
          'Unsupported organization assignment level',
        );
    }

    return this.findAll(scopedQuery, { communityUnitId });
  }

  // GET ONE COMMUNITY UNIT
  async findOne(id: string) {
    const communityUnit = await this.communityUnitRepository
      .createQueryBuilder('communityUnit')
      .leftJoinAndSelect('communityUnit.facility', 'facility')
      .leftJoinAndSelect('facility.subCounty', 'subCounty')
      .leftJoinAndSelect('subCounty.county', 'county')
      .where('communityUnit.id = :id', { id })
      .getOne();

    if (!communityUnit) {
      throw new NotFoundException(`Community Unit with ID ${id} not found`);
    }

    return communityUnit;
  }

  // UPDATE COMMUNITY UNIT
  async update(id: string, dto: UpdateCommunityUnitDto) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const communityUnitRepository = manager.getRepository(CommunityUnit);
        const facilityRepository = manager.getRepository(Facility);

        // Read the current parent to determine which Facility rows to lock.
        // This is only a snapshot; the relationship is rechecked after locking.
        const snapshot = await communityUnitRepository.findOne({
          where: { id },
        });

        if (!snapshot) {
          throw new NotFoundException(
            `Community Unit with ID ${id} not found`,
          );
        }

        const targetFacilityId = dto.facilityId ?? snapshot.facilityId;

        // Always lock old and target parents in a stable order. This matches
        // the Facility-first locking used by creation, deactivation and import.
        const facilityIds = [...new Set([
          snapshot.facilityId,
          targetFacilityId,
        ])].sort();

        const lockedFacilities = new Map<string, Facility>();

        for (const facilityId of facilityIds) {
          const facility = await facilityRepository.findOne({
            where: { id: facilityId },
            lock: { mode: 'pessimistic_write' },
          });

          if (facility) {
            lockedFacilities.set(facilityId, facility);
          }
        }

        const communityUnit = await communityUnitRepository.findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!communityUnit) {
          throw new NotFoundException(
            `Community Unit with ID ${id} not found`,
          );
        }

        // Another transaction may have moved this unit after the snapshot.
        // Abort safely rather than updating against an unlocked parent.
        if (communityUnit.facilityId !== snapshot.facilityId) {
          throw new ConflictException(
            'Community Unit facility changed during this update. Please retry.',
          );
        }

        const currentFacility = lockedFacilities.get(
          communityUnit.facilityId,
        );

        if (!currentFacility) {
          throw new NotFoundException('Parent facility not found');
        }

        if (targetFacilityId !== communityUnit.facilityId) {
          const targetFacility = lockedFacilities.get(targetFacilityId);

          if (!targetFacility || !targetFacility.isActive) {
            throw new NotFoundException(
              'Facility not found or is inactive',
            );
          }

          communityUnit.facilityId = targetFacility.id;
        }

        // An inactive parent may retain existing Community Units, but it
        // must never have a Community Unit activated beneath it.
        if (dto.isActive === true) {
          const activationFacility = lockedFacilities.get(
            communityUnit.facilityId,
          );

          if (!activationFacility || !activationFacility.isActive) {
            throw new BadRequestException(
              'Cannot activate a Community Unit under an inactive facility',
            );
          }
        }

        if (dto.name !== undefined) {
          const name = dto.name.trim();

          if (!name) {
            throw new BadRequestException(
              'Community Unit name cannot be empty',
            );
          }

          communityUnit.name = name;
        }

        if (dto.code !== undefined) {
          communityUnit.code = dto.code.trim() || null;
        }

        if (dto.isActive !== undefined) {
          communityUnit.isActive = dto.isActive;
        }

        return communityUnitRepository.save(communityUnit);
      });
    } catch (error) {
      if (this.isDuplicateEntryError(error)) {
        throw new ConflictException(
          'A Community Unit with this name already exists under this facility',
        );
      }

      throw error;
    }
  }

  // SOFT DELETE COMMUNITY UNIT
  async remove(id: string) {
    const communityUnit = await this.communityUnitRepository.findOne({
      where: { id },
    });

    if (!communityUnit) {
      throw new NotFoundException(`Community Unit with ID ${id} not found`);
    }

    await this.communityUnitRepository.softDelete(id);

    return {
      message: 'Community Unit deleted successfully',
      id,
    };
  }
}
