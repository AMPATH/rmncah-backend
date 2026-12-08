
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';

import {
  DataSource,
  IsNull,
  Repository,
} from 'typeorm';

import { Challenge } from './entities/challenge.entity.js';

import { CreateChallengeDto } from './dto/create-challenge.dto.js';
import { UpdateChallengeDto } from './dto/update-challenge.dto.js';
import { ReviewChallengeDto } from './dto/review-challenge.dto.js';

import { ChallengeStatus } from './enums/challenge-status.enum.js';

import { Facility } from '../../../facilities/entities/facility.entity.js';
import { Cohort } from '../../cohorts/entities/cohort.entity.js';
import { CohortMentee } from '../../cohorts/entities/cohort-mentee.entity.js';
import { CohortMembershipStatus } from '../../cohorts/enum/cohorts.enum.js';

import { CohortModuleAssignment } from '../../cohorts/cohort-module-assignments/entities/cohort-module-assignment.entity.js';

import { TrainingModule } from '../../modules/training-modules/entities/training-module.entity.js';

import { Feedback } from '../entities/feedback.entity.js';

import { UserOrganizationAssignment } from '../../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';
import { OrganizationLevel } from '../../../shared/user-organization-assignments/enum/organization-level.enum.js';

import { AuditService } from '../../../shared/audit/audit.service.js';
import { AuditAction } from '../../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../../shared/audit/enums/audit-module.enum.js';

@Injectable()
export class ChallengesService {
  constructor(
    private readonly dataSource: DataSource,

    @InjectRepository(Challenge)
    private readonly challengeRepository: Repository<Challenge>,

    private readonly audit: AuditService,
  ) {}

  // --------------------------------------------------
  // VALIDATE REPORTER ACCESS TO FACILITY
  // --------------------------------------------------

  private async validateFacilityAccess(
    userId: string,
    facilityId: string,
    cohortId?: string | null,
  ): Promise<void> {
    const facilityRepository =
      this.dataSource.getRepository(Facility);

    const cohortRepository =
      this.dataSource.getRepository(Cohort);

    const membershipRepository =
      this.dataSource.getRepository(CohortMentee);

    const organizationRepository =
      this.dataSource.getRepository(UserOrganizationAssignment);

    const facility = await facilityRepository.findOne({
      where: {
        id: facilityId,
        isActive: true,
      },
    });

    if (!facility) {
      throw new NotFoundException(
        'Facility not found or inactive.',
      );
    }

    // When a cohort is supplied, it must belong
    // to the selected facility.

    if (cohortId) {
      const cohort = await cohortRepository.findOne({
        where: {
          id: cohortId,
        },
      });

      if (!cohort) {
        throw new NotFoundException('Cohort not found.');
      }

      if (cohort.facilityId !== facilityId) {
        throw new BadRequestException(
          'The selected cohort does not belong to this facility.',
        );
      }

      // Assigned mentor can report for this cohort.

      if (cohort.mentorId === userId) {
        return;
      }

      // Active mentee can report for this cohort.

      const membership = await membershipRepository.findOne({
        where: {
          cohortId,
          menteeId: userId,
          status: CohortMembershipStatus.ACTIVE,
        },
      });

      if (membership) {
        return;
      }

      throw new ForbiddenException(
        'You are not the assigned mentor or an active mentee in this cohort.',
      );
    }

    // Without a cohort, check for an active facility assignment.

    const facilityAssignment =
      await organizationRepository.findOne({
        where: {
          userId,
          level: OrganizationLevel.FACILITY,
          facilityId,
          endDate: IsNull(),
        },
      });

    if (facilityAssignment) {
      return;
    }

    // Alternatively, an assigned mentor can report
    // for a facility where they have a cohort.

    const mentorCohort = await cohortRepository.findOne({
      where: {
        mentorId: userId,
        facilityId,
      },
    });

    if (mentorCohort) {
      return;
    }

    // Alternatively, an active mentee can report
    // for a facility where they have cohort membership.

    const menteeMembership = await membershipRepository
      .createQueryBuilder('membership')
      .innerJoin('membership.cohort', 'cohort')
      .where('membership.menteeId = :userId', { userId })
      .andWhere(
        'membership.status = :status',
        { status: CohortMembershipStatus.ACTIVE },
      )
      .andWhere('cohort.facilityId = :facilityId', {
        facilityId,
      })
      .getOne();

    if (menteeMembership) {
      return;
    }

    throw new ForbiddenException(
      'You are not assigned to this facility and cannot report a challenge for it.',
    );
  }

  // --------------------------------------------------
  // VALIDATE OPTIONAL COHORT AND MODULE
  // --------------------------------------------------

  private async validateChallengeContext(
    facilityId: string,
    cohortId?: string | null,
    trainingModuleId?: string | null,
  ): Promise<void> {
    const cohortRepository =
      this.dataSource.getRepository(Cohort);

    const moduleRepository =
      this.dataSource.getRepository(TrainingModule);

    const assignmentRepository =
      this.dataSource.getRepository(CohortModuleAssignment);

    if (cohortId) {
      const cohort = await cohortRepository.findOne({
        where: {
          id: cohortId,
        },
      });

      if (!cohort) {
        throw new NotFoundException('Cohort not found.');
      }

      if (cohort.facilityId !== facilityId) {
        throw new BadRequestException(
          'The cohort does not belong to the selected facility.',
        );
      }
    }

    if (trainingModuleId) {
      const trainingModule = await moduleRepository.findOne({
        where: {
          id: trainingModuleId,
        },
      });

      if (!trainingModule) {
        throw new NotFoundException(
          'Training module not found.',
        );
      }

      // When a cohort is supplied, the module must
      // be assigned to that cohort.

      if (cohortId) {
        const assignment = await assignmentRepository.findOne({
          where: {
            cohortId,
            trainingModuleId,
          },
        });

        if (!assignment) {
          throw new BadRequestException(
            'The selected training module is not assigned to this cohort.',
          );
        }
      }
    }
  }

  // --------------------------------------------------
  // VALIDATE OPTIONAL FEEDBACK ASSOCIATION
  // --------------------------------------------------

  private async validateFeedbackAssociation(
    feedbackId: string | null | undefined,
    facilityId: string,
    cohortId?: string | null,
    trainingModuleId?: string | null,
  ): Promise<void> {
    if (!feedbackId) {
      return;
    }

    const feedbackRepository =
      this.dataSource.getRepository(Feedback);

    const feedback = await feedbackRepository.findOne({
      where: {
        id: feedbackId,
      },
      relations: {
        cohort: true,
      },
    });

    if (!feedback) {
      throw new NotFoundException(
        'The linked feedback record was not found.',
      );
    }

    if (feedback.cohort.facilityId !== facilityId) {
      throw new BadRequestException(
        'The linked feedback does not belong to the selected facility.',
      );
    }

    if (cohortId && feedback.cohortId !== cohortId) {
      throw new BadRequestException(
        'The linked feedback belongs to a different cohort.',
      );
    }

    if (
      trainingModuleId &&
      feedback.trainingModuleId !== trainingModuleId
    ) {
      throw new BadRequestException(
        'The linked feedback belongs to a different training module.',
      );
    }
  }

  // --------------------------------------------------
  // CREATE CHALLENGE
  // --------------------------------------------------

  async create(
    userId: string,
    dto: CreateChallengeDto,
  ) {
    await this.validateFacilityAccess(
      userId,
      dto.facilityId,
      dto.cohortId,
    );

    await this.validateChallengeContext(
      dto.facilityId,
      dto.cohortId,
      dto.trainingModuleId,
    );

    await this.validateFeedbackAssociation(
      dto.feedbackId,
      dto.facilityId,
      dto.cohortId,
      dto.trainingModuleId,
    );

    const challenge = this.challengeRepository.create({
      ...dto,
      cohortId: dto.cohortId ?? null,
      trainingModuleId: dto.trainingModuleId ?? null,
      feedbackId: dto.feedbackId ?? null,
      reportedById: userId,
      status: ChallengeStatus.REPORTED,
    });

    const saved = await this.challengeRepository.save(challenge);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.CREATED,
      actorUserId: userId,
      entityType: 'CHALLENGE',
      entityId: saved.id,
      description: 'Challenge reported',
      afterValues: { facilityId: dto.facilityId, status: saved.status },
    });

    return saved;
  }

  // --------------------------------------------------
  // VIEW OWN CHALLENGES
  // --------------------------------------------------

  async findMyChallenges(userId: string) {
    return this.challengeRepository.find({
      where: {
        reportedById: userId,
      },
      relations: {
        facility: true,
        cohort: true,
        trainingModule: true,
        feedback: true,
        reviewedBy: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }

  // --------------------------------------------------
  // FIND ONE OWN CHALLENGE
  // --------------------------------------------------

  async findMyChallengeById(
    challengeId: string,
    userId: string,
  ) {
    const challenge = await this.challengeRepository.findOne({
      where: {
        id: challengeId,
        reportedById: userId,
      },
      relations: {
        facility: true,
        cohort: true,
        trainingModule: true,
        feedback: true,
        reviewedBy: true,
      },
    });

    if (!challenge) {
      throw new NotFoundException(
        'Challenge not found.',
      );
    }

    return challenge;
  }

  // --------------------------------------------------
  // UPDATE OWN CHALLENGE
  // --------------------------------------------------

  async updateOwnChallenge(
    challengeId: string,
    userId: string,
    dto: UpdateChallengeDto,
  ) {
    const challenge = await this.challengeRepository.findOne({
      where: {
        id: challengeId,
        reportedById: userId,
      },
    });

    if (!challenge) {
      throw new NotFoundException(
        'Challenge not found.',
      );
    }

    if (challenge.status !== ChallengeStatus.REPORTED) {
      throw new BadRequestException(
        'A challenge can only be edited while its status is REPORTED.',
      );
    }

    const facilityId = dto.facilityId ?? challenge.facilityId;
    const cohortId = dto.cohortId ?? challenge.cohortId;
    const trainingModuleId =
      dto.trainingModuleId ?? challenge.trainingModuleId;
    const feedbackId = dto.feedbackId ?? challenge.feedbackId;

    await this.validateFacilityAccess(
      userId,
      facilityId,
      cohortId,
    );

    await this.validateChallengeContext(
      facilityId,
      cohortId,
      trainingModuleId,
    );

    await this.validateFeedbackAssociation(
      feedbackId,
      facilityId,
      cohortId,
      trainingModuleId,
    );

    const beforeValues = { facilityId: challenge.facilityId, status: challenge.status };

    Object.assign(challenge, dto);

    const saved = await this.challengeRepository.save(challenge);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: userId,
      entityType: 'CHALLENGE',
      entityId: challengeId,
      description: 'Challenge updated',
      beforeValues: { facilityId: beforeValues.facilityId, status: beforeValues.status },
      afterValues: { facilityId: saved.facilityId, status: saved.status },
    });

    return saved;
  }

  // --------------------------------------------------
  // GET COUNTIES ASSIGNED TO COUNTY MENTOR RH
  // --------------------------------------------------

  private async getAssignedCountyIds(
    countyMentorId: string,
  ): Promise<string[]> {
    const organizationRepository =
      this.dataSource.getRepository(
        UserOrganizationAssignment,
      );

    const assignments = await organizationRepository.find({
      where: {
        userId: countyMentorId,
        level: OrganizationLevel.COUNTY,
        endDate: IsNull(),
      },
    });

    return [
      ...new Set(
        assignments
          .map((assignment) => assignment.countyId)
          .filter(
            (countyId): countyId is string => !!countyId,
          ),
      ),
    ];
  }

  // --------------------------------------------------
  // VIEW CHALLENGES WITHIN ASSIGNED COUNTY
  // --------------------------------------------------

  async findCountyChallenges(countyMentorId: string) {
    const countyIds =
      await this.getAssignedCountyIds(countyMentorId);

    if (countyIds.length === 0) {
      return [];
    }

    return this.challengeRepository
      .createQueryBuilder('challenge')
      .innerJoinAndSelect(
        'challenge.reportedBy',
        'reporter',
      )
      .innerJoinAndSelect(
        'challenge.facility',
        'facility',
      )
      .leftJoinAndSelect(
        'challenge.cohort',
        'cohort',
      )
      .leftJoinAndSelect(
        'challenge.trainingModule',
        'trainingModule',
      )
      .leftJoinAndSelect(
        'challenge.feedback',
        'feedback',
      )
      .leftJoinAndSelect(
        'challenge.reviewedBy',
        'reviewer',
      )
      .innerJoin(
        'facility.subCounty',
        'subCounty',
      )
      .innerJoin(
        'subCounty.county',
        'county',
      )
      .where('county.id IN (:...countyIds)', {
        countyIds,
      })
      .orderBy('challenge.createdAt', 'DESC')
      .getMany();
  }

  // --------------------------------------------------
  // FIND ONE CHALLENGE WITHIN ASSIGNED COUNTY
  // --------------------------------------------------

  private async findOneForCounty(
    challengeId: string,
    countyMentorId: string,
  ): Promise<Challenge> {
    const countyIds =
      await this.getAssignedCountyIds(countyMentorId);

    if (countyIds.length === 0) {
      throw new NotFoundException(
        'Challenge not found in your assigned county.',
      );
    }

    const challenge = await this.challengeRepository
      .createQueryBuilder('challenge')
      .leftJoinAndSelect(
        'challenge.reportedBy',
        'reporter',
      )
      .innerJoinAndSelect(
        'challenge.facility',
        'facility',
      )
      .leftJoinAndSelect(
        'challenge.cohort',
        'cohort',
      )
      .leftJoinAndSelect(
        'challenge.trainingModule',
        'trainingModule',
      )
      .leftJoinAndSelect(
        'challenge.feedback',
        'feedback',
      )
      .leftJoinAndSelect(
        'challenge.reviewedBy',
        'reviewer',
      )
      .innerJoin(
        'facility.subCounty',
        'subCounty',
      )
      .innerJoin(
        'subCounty.county',
        'county',
      )
      .where('challenge.id = :challengeId', {
        challengeId,
      })
      .andWhere('county.id IN (:...countyIds)', {
        countyIds,
      })
      .getOne();

    if (!challenge) {
      throw new NotFoundException(
        'Challenge not found in your assigned county.',
      );
    }

    return challenge;
  }

  // --------------------------------------------------
  // VIEW ONE COUNTY CHALLENGE
  // --------------------------------------------------

  async findCountyChallengeById(
    challengeId: string,
    countyMentorId: string,
  ) {
    return this.findOneForCounty(
      challengeId,
      countyMentorId,
    );
  }

  // --------------------------------------------------
  // REVIEW CHALLENGE STATUS TRANSITIONS
  // --------------------------------------------------

  private validateStatusTransition(
    currentStatus: ChallengeStatus,
    nextStatus: ChallengeStatus,
  ): void {
    const allowedTransitions: Record<
      ChallengeStatus,
      ChallengeStatus[]
    > = {
      [ChallengeStatus.REPORTED]: [
        ChallengeStatus.UNDER_REVIEW,
        ChallengeStatus.REJECTED,
      ],

      [ChallengeStatus.UNDER_REVIEW]: [
        ChallengeStatus.ACKNOWLEDGED,
        ChallengeStatus.REJECTED,
      ],

      [ChallengeStatus.ACKNOWLEDGED]: [
        ChallengeStatus.IN_PROGRESS,
        ChallengeStatus.REJECTED,
      ],

      [ChallengeStatus.IN_PROGRESS]: [
        ChallengeStatus.RESOLVED,
      ],

      [ChallengeStatus.RESOLVED]: [
        ChallengeStatus.CLOSED,
        ChallengeStatus.IN_PROGRESS,
      ],

      [ChallengeStatus.CLOSED]: [],

      [ChallengeStatus.REJECTED]: [],
    };

    if (
      !allowedTransitions[currentStatus].includes(nextStatus)
    ) {
      throw new BadRequestException(
        `Challenge cannot transition from ${currentStatus} to ${nextStatus}.`,
      );
    }
  }

  // --------------------------------------------------
  // REVIEW CHALLENGE
  // --------------------------------------------------

  async reviewChallenge(
    challengeId: string,
    countyMentorId: string,
    dto: ReviewChallengeDto,
  ) {
    const challenge = await this.findOneForCounty(
      challengeId,
      countyMentorId,
    );

    const previousStatus = challenge.status;

    this.validateStatusTransition(
      challenge.status,
      dto.status,
    );

    challenge.status = dto.status;
    challenge.reviewedById = countyMentorId;
    challenge.reviewedAt = new Date();

    if (dto.priority !== undefined) {
      challenge.priority = dto.priority;
    }

    if (dto.reviewNotes !== undefined) {
      challenge.reviewNotes = dto.reviewNotes;
    }

    if (dto.resolutionSummary !== undefined) {
      challenge.resolutionSummary = dto.resolutionSummary;
    }

    if (dto.status === ChallengeStatus.RESOLVED) {
      challenge.resolvedAt = new Date();
    }

    // Reopening a resolved challenge clears its
    // previous resolution timestamp.

    if (dto.status === ChallengeStatus.IN_PROGRESS) {
      challenge.resolvedAt = null;
    }

    const saved = await this.challengeRepository.save(challenge);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: countyMentorId,
      entityType: 'CHALLENGE',
      entityId: challengeId,
      description: 'Challenge reviewed',
      beforeValues: { status: previousStatus },
      afterValues: {
        status: saved.status,
        reviewNotes: saved.reviewNotes,
        resolutionSummary: saved.resolutionSummary,
      },
    });

    return saved;
  }
}
