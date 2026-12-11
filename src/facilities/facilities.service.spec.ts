import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';

import { FacilitiesService } from './facilities.service.js';
import { Facility } from './entities/facility.entity.js';
import { CommunityUnit } from '../locations/community-units/entities/community-unit.entity.js';
import { SubCounty } from '../locations/sub-counties/entities/sub-county.entity.js';

describe('FacilitiesService', () => {
  let service: FacilitiesService;

  let facilityRepository: {
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let communityUnitRepository: {
    count: ReturnType<typeof vi.fn>;
  };
  let manager: {
    getRepository: ReturnType<typeof vi.fn>;
  };
  let dataSource: {
    transaction: ReturnType<typeof vi.fn>;
  };

  const facility = () => ({
    id: 'facility-1',
    name: 'Test Facility',
    mflCode: 'TEST-001',
    isActive: true,
  });

  beforeEach(() => {
    facilityRepository = {
      findOne: vi.fn(),
      save: vi.fn(async (value: unknown) => value),
    };
    communityUnitRepository = {
      count: vi.fn(),
    };

    const repositories = new Map<unknown, unknown>([
      [Facility, facilityRepository],
      [CommunityUnit, communityUnitRepository],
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

    service = new FacilitiesService(
      {} as Repository<Facility>,
      {} as Repository<SubCounty>,
      {} as Repository<CommunityUnit>,
      dataSource as unknown as DataSource,
    );
  });

  describe('deactivate', () => {
    it('should reject deactivation when active Community Units exist and confirmation is absent', async () => {
      facilityRepository.findOne.mockResolvedValue(facility());
      communityUnitRepository.count
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(3);

      await expect(service.deactivate('facility-1')).rejects.toThrow(
        BadRequestException,
      );

      expect(facilityRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'facility-1' },
        lock: { mode: 'pessimistic_write' },
      });
      expect(facilityRepository.save).not.toHaveBeenCalled();
    });

    it('should deactivate after confirmation without changing Community Units', async () => {
      const existingFacility = facility();
      facilityRepository.findOne.mockResolvedValue(existingFacility);
      communityUnitRepository.count
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(3);

      const result = await service.deactivate('facility-1', true);

      expect(facilityRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'facility-1',
          isActive: false,
        }),
      );
      expect(communityUnitRepository.count).toHaveBeenCalledTimes(2);
      expect(result).toMatchObject({
        message: 'Facility deactivated successfully',
        activeCommunityUnits: 2,
        inactiveCommunityUnits: 1,
        totalCommunityUnits: 3,
        communityUnitsWillRemainUnchanged: true,
        facility: { isActive: false },
      });
    });

    it('should deactivate without confirmation when there are no active Community Units', async () => {
      facilityRepository.findOne.mockResolvedValue(facility());
      communityUnitRepository.count
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(2);

      const result = await service.deactivate('facility-1');

      expect(facilityRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ isActive: false }),
      );
      expect(result).toMatchObject({
        message: 'Facility deactivated successfully',
        activeCommunityUnits: 0,
        inactiveCommunityUnits: 2,
        totalCommunityUnits: 2,
      });
    });

    it('should throw when the Facility does not exist', async () => {
      facilityRepository.findOne.mockResolvedValue(null);

      await expect(service.deactivate('missing')).rejects.toThrow(
        NotFoundException,
      );

      expect(communityUnitRepository.count).not.toHaveBeenCalled();
      expect(facilityRepository.save).not.toHaveBeenCalled();
    });

    it('should leave an already inactive Facility unchanged', async () => {
      facilityRepository.findOne.mockResolvedValue({
        ...facility(),
        isActive: false,
      });
      communityUnitRepository.count
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(1);

      const result = await service.deactivate('facility-1');

      expect(result.message).toBe('Facility is already inactive');
      expect(facilityRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('activate', () => {
    it('should reactivate an inactive Facility under a write lock', async () => {
      facilityRepository.findOne.mockResolvedValue({
        ...facility(),
        isActive: false,
      });

      const result = await service.activate('facility-1');

      expect(facilityRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'facility-1' },
        lock: { mode: 'pessimistic_write' },
      });
      expect(facilityRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ isActive: true }),
      );
      expect(result.message).toBe('Facility activated successfully');
    });

    it('should not save when the Facility is already active', async () => {
      facilityRepository.findOne.mockResolvedValue(facility());

      const result = await service.activate('facility-1');

      expect(result.message).toBe('Facility is already active');
      expect(facilityRepository.save).not.toHaveBeenCalled();
    });
  });
});
