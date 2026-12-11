import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';

import { CommunityUnitsService } from './community-units.service.js';
import { CommunityUnit } from './entities/community-unit.entity.js';
import { Facility } from '../../facilities/entities/facility.entity.js';

describe('CommunityUnitsService', () => {
  let service: CommunityUnitsService;

  let communityUnitRepository: {
    findOne: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let facilityRepository: {
    findOne: ReturnType<typeof vi.fn>;
  };
  let manager: {
    getRepository: ReturnType<typeof vi.fn>;
  };
  let dataSource: {
    transaction: ReturnType<typeof vi.fn>;
  };

  const activeFacility = () => ({
    id: 'facility-1',
    isActive: true,
  });

  const existingUnit = () => ({
    id: 'unit-1',
    facilityId: 'facility-1',
    name: 'Test Community Unit',
    code: null,
    isActive: true,
  });

  beforeEach(() => {
    communityUnitRepository = {
      findOne: vi.fn(),
      create: vi.fn((value: unknown) => value),
      save: vi.fn(async (value: unknown) => value),
    };
    facilityRepository = {
      findOne: vi.fn(),
    };

    const repositories = new Map<unknown, unknown>([
      [CommunityUnit, communityUnitRepository],
      [Facility, facilityRepository],
    ]);

    manager = {
      getRepository: vi.fn((entity: unknown) => repositories.get(entity)),
    };

    dataSource = {
      transaction: vi.fn(
        async (callback: (transactionManager: unknown) => unknown) =>
          callback(manager),
      ),
    };

    service = new CommunityUnitsService(
      {} as Repository<CommunityUnit>,
      dataSource as unknown as DataSource,
    );
  });

  describe('create', () => {
    const dto = {
      facilityId: 'facility-1',
      name: '  New Community Unit  ',
      code: '  CU-01  ',
    };

    it('should create a Community Unit after locking and validating its Facility', async () => {
      facilityRepository.findOne.mockResolvedValue(activeFacility());
      communityUnitRepository.findOne.mockResolvedValue(null);

      const result = await service.create(dto);

      expect(facilityRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'facility-1' },
        lock: { mode: 'pessimistic_write' },
      });
      expect(communityUnitRepository.create).toHaveBeenCalledWith({
        facilityId: 'facility-1',
        name: 'New Community Unit',
        code: 'CU-01',
        isActive: true,
      });
      expect(communityUnitRepository.save).toHaveBeenCalledTimes(1);
      expect(result).toMatchObject({
        facilityId: 'facility-1',
        name: 'New Community Unit',
      });
    });

    it('should reject creation under an inactive or missing Facility', async () => {
      facilityRepository.findOne.mockResolvedValue(null);

      await expect(service.create(dto)).rejects.toThrow(NotFoundException);

      expect(communityUnitRepository.save).not.toHaveBeenCalled();
    });

    it('should reject an empty Community Unit name', async () => {
      await expect(
        service.create({ ...dto, name: '   ' } as never),
      ).rejects.toThrow(BadRequestException);

      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('should reject a duplicate Community Unit name under the same Facility', async () => {
      facilityRepository.findOne.mockResolvedValue(activeFacility());
      communityUnitRepository.findOne.mockResolvedValue(existingUnit());

      await expect(service.create(dto)).rejects.toThrow(
        'already exists under this facility',
      );

      expect(communityUnitRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('should reject reassignment to an inactive Facility', async () => {
      communityUnitRepository.findOne.mockResolvedValue(existingUnit());
      facilityRepository.findOne.mockResolvedValue({
        id: 'facility-2',
        isActive: false,
      });

      await expect(
        service.update('unit-1', { facilityId: 'facility-2' } as never),
      ).rejects.toThrow(NotFoundException);

      expect(facilityRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'facility-2' },
        lock: { mode: 'pessimistic_write' },
      });
      expect(communityUnitRepository.save).not.toHaveBeenCalled();
    });

    it('should reassign to an active Facility and save the unit', async () => {
      communityUnitRepository.findOne.mockResolvedValue(existingUnit());
      facilityRepository.findOne.mockResolvedValue({
        id: 'facility-2',
        isActive: true,
      });

      const result = await service.update('unit-1', {
        facilityId: 'facility-2',
      } as never);

      expect(communityUnitRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'unit-1' },
        lock: { mode: 'pessimistic_write' },
      });
      expect(facilityRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'facility-2' },
        lock: { mode: 'pessimistic_write' },
      });
      expect(communityUnitRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ facilityId: 'facility-2' }),
      );
      expect(result.facilityId).toBe('facility-2');
    });

    it('should update a Community Unit without looking up a Facility when it is not being reassigned', async () => {
      communityUnitRepository.findOne.mockResolvedValue(existingUnit());

      await service.update('unit-1', { name: 'Updated Unit' } as never);

      expect(facilityRepository.findOne).not.toHaveBeenCalled();
      expect(communityUnitRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Updated Unit' }),
      );
    });

    it('should throw when the Community Unit does not exist', async () => {
      communityUnitRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update('missing', { name: 'Updated Unit' } as never),
      ).rejects.toThrow(NotFoundException);

      expect(communityUnitRepository.save).not.toHaveBeenCalled();
    });
  });
});
