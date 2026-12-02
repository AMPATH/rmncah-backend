import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Facility } from '../../../facilities/entities/facility.entity.js';
import { UserRoleAssignment } from '../../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { AccountStatus } from '../../../shared/users/enum/users.enum.js';

import { CreateEscalationMatrixDto } from './dto/create-escalation-matrix.dto.js';
import { UpdateEscalationMatrixDto } from './dto/update-escalation-matrix.dto.js';
import { EscalationMatrix } from './escalation-matrix.entity.js';

const COORDINATOR_ROLE = 'PCN_COORDINATOR';
const DEFAULT_ACCEPTANCE_DAYS = 3;

@Injectable()
export class EscalationMatrixService {
  constructor(
    @InjectRepository(EscalationMatrix)
    private readonly matrixRepository: Repository<EscalationMatrix>,

    @InjectRepository(Facility)
    private readonly facilityRepository: Repository<Facility>,

    @InjectRepository(UserRoleAssignment)
    private readonly userRoleAssignmentRepository: Repository<UserRoleAssignment>,
  ) {}

  async findAll(facilityId?: string) {
    const rows = await this.matrixRepository.find({
      where: facilityId ? { facilityId } : {},
      relations: { facility: true, escalateToUser: true },
      order: { activeFrom: 'DESC' },
    });

    return rows.map((row) => this.toResponse(row));
  }

  async create(dto: CreateEscalationMatrixDto, userId: string) {
    const facility = await this.facilityRepository.findOne({
      where: { id: dto.facilityId, isActive: true },
      select: { id: true },
    });

    if (!facility) {
      throw new BadRequestException(
        'The selected facility does not exist or is inactive.',
      );
    }

    await this.assertCoordinator(dto.escalateToUserId);

    const activeFrom = dto.activeFrom ?? this.getNairobiDate();
    const activeTo = dto.activeTo ?? null;

    this.assertDates(activeFrom, activeTo);
    await this.assertNoOverlap(dto.facilityId, activeFrom, activeTo, null);

    const row = await this.matrixRepository.save(
      this.matrixRepository.create({
        facilityId: dto.facilityId,
        escalateToUserId: dto.escalateToUserId,
        acceptanceDays: dto.acceptanceDays ?? DEFAULT_ACCEPTANCE_DAYS,
        activeFrom,
        activeTo,
        createdBy: userId,
        updatedBy: userId,
      }),
    );

    return this.findOneResponse(row.id);
  }

  async update(
    id: string,
    dto: UpdateEscalationMatrixDto,
    userId: string,
  ) {
    const row = await this.matrixRepository.findOne({ where: { id } });

    if (!row) {
      throw new NotFoundException(
        'Escalation matrix entry was not found.',
      );
    }

    if (dto.escalateToUserId !== undefined) {
      await this.assertCoordinator(dto.escalateToUserId);
      row.escalateToUserId = dto.escalateToUserId;
    }

    if (dto.acceptanceDays !== undefined) {
      row.acceptanceDays = dto.acceptanceDays;
    }

    if (dto.activeFrom !== undefined) {
      row.activeFrom = dto.activeFrom;
    }

    if (dto.activeTo !== undefined) {
      row.activeTo = dto.activeTo;
    }

    this.assertDates(row.activeFrom, row.activeTo);
    await this.assertNoOverlap(
      row.facilityId,
      row.activeFrom,
      row.activeTo,
      row.id,
    );

    row.updatedBy = userId;
    await this.matrixRepository.save(row);

    return this.findOneResponse(row.id);
  }

  private async findOneResponse(id: string) {
    const row = await this.matrixRepository.findOneOrFail({
      where: { id },
      relations: { facility: true, escalateToUser: true },
    });

    return this.toResponse(row);
  }

  private toResponse(row: EscalationMatrix) {
    return {
      id: row.id,
      facilityId: row.facilityId,
      facilityName: row.facility?.name ?? null,
      escalateToUserId: row.escalateToUserId,
      escalateToName: row.escalateToUser
        ? `${row.escalateToUser.firstName} ${row.escalateToUser.lastName}`
        : null,
      acceptanceDays: row.acceptanceDays,
      activeFrom: row.activeFrom,
      activeTo: row.activeTo,
      updatedAt: row.updatedAt,
    };
  }

  /**
   * The person must hold an active PCN Coordinator role.
   */
  private async assertCoordinator(userId: string): Promise<void> {
    const now = new Date();

    const roleAssignment = await this.userRoleAssignmentRepository
      .createQueryBuilder('userRoleAssignment')
      .innerJoin('userRoleAssignment.user', 'user')
      .innerJoin('userRoleAssignment.role', 'role')
      .where('userRoleAssignment.userId = :userId', { userId })
      .andWhere('role.code = :roleCode', {
        roleCode: COORDINATOR_ROLE,
      })
      .andWhere('role.isActive = :roleActive', {
        roleActive: true,
      })
      .andWhere('user.status = :activeStatus', {
        activeStatus: AccountStatus.ACTIVE,
      })
      .andWhere('user.deletedAt IS NULL')
      .andWhere('userRoleAssignment.revokedAt IS NULL')
      .andWhere(
        '(userRoleAssignment.expiresAt IS NULL OR userRoleAssignment.expiresAt > :now)',
        { now },
      )
      .getOne();

    if (!roleAssignment) {
      throw new BadRequestException(
        'Escalations can only go to an active user with the PCN Coordinator role.',
      );
    }
  }

  private assertDates(
    activeFrom: string,
    activeTo: string | null,
  ): void {
    if (activeTo !== null && activeTo < activeFrom) {
      throw new BadRequestException(
        'activeTo cannot be earlier than activeFrom.',
      );
    }
  }

  /**
   * One entry per facility for any given day.
   */
  private async assertNoOverlap(
    facilityId: string,
    activeFrom: string,
    activeTo: string | null,
    excludeId: string | null,
  ): Promise<void> {
    const query = this.matrixRepository
      .createQueryBuilder('matrix')
      .where('matrix.facilityId = :facilityId', { facilityId })
      .andWhere(
        '(matrix.activeTo IS NULL OR matrix.activeTo >= :activeFrom)',
        { activeFrom },
      );

    if (activeTo !== null) {
      query.andWhere('matrix.activeFrom <= :activeTo', { activeTo });
    }

    if (excludeId) {
      query.andWhere('matrix.id <> :excludeId', { excludeId });
    }

    if (await query.getOne()) {
      throw new ConflictException(
        'This facility already has an escalation matrix entry for those dates. End that entry first.',
      );
    }
  }

  private getNairobiDate(): string {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Nairobi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());

    const get = (type: string) =>
      parts.find((part) => part.type === type)?.value;

    return `${get('year')}-${get('month')}-${get('day')}`;
  }
}
