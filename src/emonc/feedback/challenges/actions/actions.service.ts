
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';

import { ChallengeAction } from './entities/challenge-action.entity.js';
import { Challenge } from '../entities/challenge.entity.js';
import { User } from '../../../../shared/users/entities/user.entity.js';
import { AccountStatus } from '../../../../shared/users/enum/users.enum.js';

import { UserOrganizationAssignment } from '../../../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';
import { OrganizationLevel } from '../../../../shared/user-organization-assignments/enum/organization-level.enum.js';

import { CreateChallengeActionDto } from './dto/create-challenge-action.dto.js';
import { UpdateChallengeActionDto } from './dto/update-challenge-action.dto.js';
import { SubmitChallengeActionDto } from './dto/submit-challenge-action.dto.js';

import { ChallengeActionStatus } from './enums/challenge-action-status.enum.js';

@Injectable()
export class ActionsService {
  constructor(
    private readonly dataSource: DataSource,

    @InjectRepository(ChallengeAction)
    private readonly actionRepository: Repository<ChallengeAction>,
  ) {}

  // --------------------------------------------------
  // GET COUNTIES ASSIGNED TO COUNTY MENTOR RH
  // --------------------------------------------------

  private async getAssignedCountyIds(
    countyMentorId: string,
  ): Promise<string[]> {
    const organizationRepository =
      this.dataSource.getRepository(UserOrganizationAssignment);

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
  // FIND CHALLENGE WITHIN ASSIGNED COUNTY
  // --------------------------------------------------

  private async findChallengeForCounty(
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

    const challengeRepository =
      this.dataSource.getRepository(Challenge);

    const challenge = await challengeRepository
      .createQueryBuilder('challenge')
      .innerJoinAndSelect('challenge.facility', 'facility')
      .innerJoin('facility.subCounty', 'subCounty')
      .innerJoin('subCounty.county', 'county')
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
  // FIND ACTION BY ID
  // --------------------------------------------------

  private async findActionById(
    actionId: string,
  ): Promise<ChallengeAction> {
    const action = await this.actionRepository.findOne({
      where: {
        id: actionId,
      },
      relations: {
        challenge: {
          facility: {
            subCounty: {
              county: true,
            },
          },
        },
        assignedTo: true,
        createdBy: true,
        verifiedBy: true,
      },
    });

    if (!action) {
      throw new NotFoundException(
        'Challenge action not found.',
      );
    }

    return action;
  }

  // --------------------------------------------------
  // VALIDATE ASSIGNED USER
  // --------------------------------------------------

  private async validateAssignedUser(
    userId: string,
  ): Promise<void> {
    const userRepository =
      this.dataSource.getRepository(User);

    const user = await userRepository.findOne({
      where: {
        id: userId,
        status: AccountStatus.ACTIVE,
      },
    });

    if (!user) {
      throw new NotFoundException(
        'The assigned user does not exist or is not active.',
      );
    }
  }

  // --------------------------------------------------
  // CREATE CHALLENGE ACTION
  // --------------------------------------------------

  async create(
    countyMentorId: string,
    dto: CreateChallengeActionDto,
  ) {
    await this.findChallengeForCounty(
      dto.challengeId,
      countyMentorId,
    );

    await this.validateAssignedUser(dto.assignedToId);

    const action = this.actionRepository.create({
      challengeId: dto.challengeId,
      assignedToId: dto.assignedToId,
      createdById: countyMentorId,
      title: dto.title,
      description: dto.description,
      expectedOutcome: dto.expectedOutcome ?? null,
      dueDate: dto.dueDate,
      status: ChallengeActionStatus.PENDING,
    });

    return this.actionRepository.save(action);
  }

  // --------------------------------------------------
  // VIEW ACTIONS CREATED BY USER
  // --------------------------------------------------

  async findMyCreatedActions(userId: string) {
    return this.actionRepository.find({
      where: {
        createdById: userId,
      },
      relations: {
        challenge: true,
        assignedTo: true,
        createdBy: true,
        verifiedBy: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }

  // --------------------------------------------------
  // VIEW ACTIONS ASSIGNED TO USER
  // --------------------------------------------------

  async findMyAssignedActions(userId: string) {
    return this.actionRepository.find({
      where: {
        assignedToId: userId,
      },
      relations: {
        challenge: true,
        assignedTo: true,
        createdBy: true,
        verifiedBy: true,
      },
      order: {
        dueDate: 'ASC',
        createdAt: 'DESC',
      },
    });
  }

  // --------------------------------------------------
  // VIEW ACTIONS FOR A CHALLENGE
  // --------------------------------------------------

  async findByChallenge(
    challengeId: string,
    countyMentorId: string,
  ) {
    await this.findChallengeForCounty(
      challengeId,
      countyMentorId,
    );

    return this.actionRepository.find({
      where: {
        challengeId,
      },
      relations: {
        assignedTo: true,
        createdBy: true,
        verifiedBy: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }

  // --------------------------------------------------
  // UPDATE ACTION
  // --------------------------------------------------

  async update(
    actionId: string,
    userId: string,
    dto: UpdateChallengeActionDto,
  ) {
    const action = await this.findActionById(actionId);

    if (action.createdById !== userId) {
      throw new ForbiddenException(
        'Only the user who created this action can update it.',
      );
    }

    if (action.status !== ChallengeActionStatus.PENDING) {
      throw new BadRequestException(
        'Only pending actions can be updated.',
      );
    }

    if (dto.challengeId !== undefined) {
      throw new BadRequestException(
        'An action cannot be moved to another challenge.',
      );
    }

    if (dto.assignedToId !== undefined) {
      await this.validateAssignedUser(dto.assignedToId);
      action.assignedToId = dto.assignedToId;
    }

    if (dto.title !== undefined) {
      action.title = dto.title;
    }

    if (dto.description !== undefined) {
      action.description = dto.description;
    }

    if (dto.expectedOutcome !== undefined) {
      action.expectedOutcome = dto.expectedOutcome;
    }

    if (dto.dueDate !== undefined) {
      action.dueDate = dto.dueDate;
    }

    return this.actionRepository.save(action);
  }

  // --------------------------------------------------
  // SUBMIT ACTION FOR REVIEW
  // --------------------------------------------------

  async submitForReview(
    actionId: string,
    assignedUserId: string,
    dto: SubmitChallengeActionDto,
  ) {
    const action = await this.findActionById(actionId);

    if (action.assignedToId !== assignedUserId) {
      throw new ForbiddenException(
        'Only the assigned user can submit this action.',
      );
    }

    const allowedStatuses = [
      ChallengeActionStatus.PENDING,
      ChallengeActionStatus.IN_PROGRESS,
      ChallengeActionStatus.NEEDS_REVISION,
    ];

    if (!allowedStatuses.includes(action.status)) {
      throw new BadRequestException(
        'This action cannot be submitted in its current status.',
      );
    }

    action.completionNotes = dto.completionNotes;
    action.status = ChallengeActionStatus.SUBMITTED_FOR_REVIEW;
    action.submittedAt = new Date();
    action.reviewNotes = null;
    action.verifiedById = null;
    action.verifiedAt = null;

    return this.actionRepository.save(action);
  }

  // --------------------------------------------------
  // REVIEW ACTION
  // --------------------------------------------------

  async reviewAction(
    actionId: string,
    countyMentorId: string,
    status:
      | ChallengeActionStatus.COMPLETED
      | ChallengeActionStatus.NEEDS_REVISION,
    reviewNotes?: string,
  ) {
    const action = await this.findActionById(actionId);

    await this.findChallengeForCounty(
      action.challengeId,
      countyMentorId,
    );

    if (
      action.status !==
      ChallengeActionStatus.SUBMITTED_FOR_REVIEW
    ) {
      throw new BadRequestException(
        'Only actions submitted for review can be reviewed.',
      );
    }

    if (
      status !== ChallengeActionStatus.COMPLETED &&
      status !== ChallengeActionStatus.NEEDS_REVISION
    ) {
      throw new BadRequestException(
        'Review status must be COMPLETED or NEEDS_REVISION.',
      );
    }

    if (
      status === ChallengeActionStatus.NEEDS_REVISION &&
      !reviewNotes?.trim()
    ) {
      throw new BadRequestException(
        'Review notes are required when requesting a revision.',
      );
    }

    action.status = status;
    action.reviewNotes = reviewNotes?.trim() || null;

    if (status === ChallengeActionStatus.COMPLETED) {
      action.verifiedById = countyMentorId;
      action.verifiedAt = new Date();
    } else {
      action.verifiedById = null;
      action.verifiedAt = null;
    }

    return this.actionRepository.save(action);
  }

  // --------------------------------------------------
  // VIEW ONE ACTION
  // --------------------------------------------------

  async findOne(
    actionId: string,
    userId: string,
  ) {
    const action = await this.findActionById(actionId);

    const isCreator = action.createdById === userId;
    const isAssignee = action.assignedToId === userId;

    if (isCreator || isAssignee) {
      return action;
    }

    // County Mentor RH can view actions belonging
    // to challenges in their assigned county.

    await this.findChallengeForCounty(
      action.challengeId,
      userId,
    );

    return action;
  }
}
