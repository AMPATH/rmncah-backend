
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';

import {
  DataSource,
  IsNull,
  Repository,
} from 'typeorm';

import { Feedback } from './entities/feedback.entity.js';

import { CreateFeedbackDto } from './dto/create-feedback.dto.js';
import { UpdateFeedbackDto } from './dto/update-feedback.dto.js';
import { ReviewFeedbackDto } from './dto/review-feedback.dto.js';

import { FeedbackStatus } from './enums/feedback-status.enum.js';

import { UserOrganizationAssignment } from '../../shared/user-organization-assignments/entities/user-organization-assignment.entity.js';

import { OrganizationLevel } from '../../shared/users/enum/users.enum.js';

import { Cohort } from '../cohorts/entities/cohort.entity.js';

import { CohortMentee } from '../cohorts/entities/cohort-mentee.entity.js';

import { CohortModuleAssignment } from '../cohorts/cohort-module-assignments/entities/cohort-module-assignment.entity.js';

import { CohortMembershipStatus } from '../cohorts/enum/cohorts.enum.js';

import { AuditService } from '../../shared/audit/audit.service.js';
import { AuditAction } from '../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../shared/audit/enums/audit-module.enum.js';

@Injectable()
export class FeedbackService {
  constructor(
    private readonly dataSource: DataSource,

    @InjectRepository(Feedback)
    private readonly feedbackRepository: Repository<Feedback>,

    private readonly audit: AuditService,
  ) {}

  // --------------------------------------------------
  // VALIDATE COHORT, MODULE AND SUBMITTER
  // --------------------------------------------------

  private async validateFeedbackContext(
    userId: string,
    cohortId: string,
    trainingModuleId: string,
  ): Promise<void> {
    const cohortRepository =
      this.dataSource.getRepository(Cohort);

    const membershipRepository =
      this.dataSource.getRepository(CohortMentee);

    const assignmentRepository =
      this.dataSource.getRepository(CohortModuleAssignment);

    // 1. Verify that the cohort exists.
    const cohort = await cohortRepository.findOne({
      where: {
        id: cohortId,
      },
    });

    if (!cohort) {
      throw new NotFoundException(
        'Cohort not found.',
      );
    }

    // 2. Verify that the training module is assigned
    // to the selected cohort.
    const moduleAssignment =
      await assignmentRepository.findOne({
        where: {
          cohortId,
          trainingModuleId,
        },
      });

    if (!moduleAssignment) {
      throw new BadRequestException(
        'The selected training module is not assigned to this cohort.',
      );
    }

    // 3. Check whether the submitter is the assigned mentor.
    const isAssignedMentor =
      cohort.mentorId === userId;

    if (isAssignedMentor) {
      return;
    }

    // 4. Otherwise, verify active mentee membership.
    const membership =
      await membershipRepository.findOne({
        where: {
          cohortId,
          menteeId: userId,
          status: CohortMembershipStatus.ACTIVE,
        },
      });

    if (!membership) {
      throw new BadRequestException(
        'You must be an active member of this cohort or its assigned mentor to submit feedback.',
      );
    }
  }

  // --------------------------------------------------
  // SUBMIT FEEDBACK
  // --------------------------------------------------

  async create(
    userId: string,
    dto: CreateFeedbackDto,
  ) {
    await this.validateFeedbackContext(
      userId,
      dto.cohortId,
      dto.trainingModuleId,
    );

    const feedback = this.feedbackRepository.create({
      ...dto,
      submittedById: userId,
      status: FeedbackStatus.SUBMITTED,
    });

    const saved = await this.feedbackRepository.save(feedback);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.CREATED,
      actorUserId: userId,
      entityType: 'FEEDBACK',
      entityId: saved.id,
      description: 'Feedback submitted',
      afterValues: { cohortId: saved.cohortId, status: saved.status },
    });

    return saved;
  }

  // --------------------------------------------------
  // VIEW OWN FEEDBACK
  // --------------------------------------------------

  async findMyFeedback(userId: string) {
    return this.feedbackRepository.find({
      where: {
        submittedById: userId,
      },
      relations: {
        cohort: true,
        trainingModule: true,
        reviewedBy: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }

  // --------------------------------------------------
  // UPDATE OWN FEEDBACK
  // --------------------------------------------------

  async updateOwnFeedback(
    feedbackId: string,
    userId: string,
    dto: UpdateFeedbackDto,
  ) {
    const feedback = await this.feedbackRepository.findOne({
      where: {
        id: feedbackId,
        submittedById: userId,
      },
    });

    if (!feedback) {
      throw new NotFoundException(
        'Feedback not found.',
      );
    }

    if (feedback.status !== FeedbackStatus.SUBMITTED) {
      throw new BadRequestException(
        'Feedback can only be updated while its status is SUBMITTED.',
      );
    }

    // Validate the existing or updated cohort/module association.
    await this.validateFeedbackContext(
      userId,
      dto.cohortId ?? feedback.cohortId,
      dto.trainingModuleId ?? feedback.trainingModuleId,
    );

    const beforeValues = { cohortId: feedback.cohortId, status: feedback.status };

    Object.assign(feedback, dto);

    const saved = await this.feedbackRepository.save(feedback);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: userId,
      entityType: 'FEEDBACK',
      entityId: feedbackId,
      description: 'Feedback updated',
      beforeValues,
      afterValues: { cohortId: saved.cohortId, status: saved.status },
    });

    return saved;
  }

  // --------------------------------------------------
  // GET COUNTIES ASSIGNED TO COUNTY MENTOR RH
  // --------------------------------------------------

  private async getAssignedCountyIds(
    countyMentorId: string,
  ): Promise<string[]> {
    const organizationAssignmentRepository =
      this.dataSource.getRepository(
        UserOrganizationAssignment,
      );

    const assignments =
      await organizationAssignmentRepository.find({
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
  // VIEW FEEDBACK WITHIN ASSIGNED COUNTY
  // --------------------------------------------------

  async findCountyFeedback(countyMentorId: string) {
    const countyIds =
      await this.getAssignedCountyIds(countyMentorId);

    if (countyIds.length === 0) {
      return [];
    }

    return this.feedbackRepository
      .createQueryBuilder('feedback')
      .innerJoinAndSelect(
        'feedback.submittedBy',
        'submitter',
      )
      .innerJoinAndSelect(
        'feedback.cohort',
        'cohort',
      )
      .innerJoinAndSelect(
        'feedback.trainingModule',
        'trainingModule',
      )
      .leftJoinAndSelect(
        'feedback.reviewedBy',
        'reviewer',
      )
      .innerJoin(
        'cohort.facility',
        'facility',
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
      .orderBy('feedback.createdAt', 'DESC')
      .getMany();
  }

  // --------------------------------------------------
  // FIND ONE FEEDBACK WITHIN ASSIGNED COUNTY
  // --------------------------------------------------

  private async findOneForCounty(
    feedbackId: string,
    countyMentorId: string,
  ): Promise<Feedback> {
    const countyIds =
      await this.getAssignedCountyIds(countyMentorId);

    if (countyIds.length === 0) {
      throw new NotFoundException(
        'Feedback not found in your assigned county.',
      );
    }

    const feedback = await this.feedbackRepository
      .createQueryBuilder('feedback')
      .leftJoinAndSelect(
        'feedback.submittedBy',
        'submitter',
      )
      .innerJoinAndSelect(
        'feedback.cohort',
        'cohort',
      )
      .innerJoinAndSelect(
        'feedback.trainingModule',
        'trainingModule',
      )
      .leftJoinAndSelect(
        'feedback.reviewedBy',
        'reviewer',
      )
      .innerJoin(
        'cohort.facility',
        'facility',
      )
      .innerJoin(
        'facility.subCounty',
        'subCounty',
      )
      .innerJoin(
        'subCounty.county',
        'county',
      )
      .where('feedback.id = :feedbackId', {
        feedbackId,
      })
      .andWhere('county.id IN (:...countyIds)', {
        countyIds,
      })
      .getOne();

    if (!feedback) {
      throw new NotFoundException(
        'Feedback not found in your assigned county.',
      );
    }

    return feedback;
  }

  // --------------------------------------------------
  // VIEW ONE COUNTY FEEDBACK
  // --------------------------------------------------

  async findCountyFeedbackById(
    feedbackId: string,
    countyMentorId: string,
  ) {
    return this.findOneForCounty(
      feedbackId,
      countyMentorId,
    );
  }

  // --------------------------------------------------
  // REVIEW AND RESPOND TO FEEDBACK
  // --------------------------------------------------

  async reviewFeedback(
    feedbackId: string,
    countyMentorId: string,
    dto: ReviewFeedbackDto,
  ) {
    const feedback = await this.findOneForCounty(
      feedbackId,
      countyMentorId,
    );

    if (feedback.status === FeedbackStatus.CLOSED) {
      throw new BadRequestException(
        'Closed feedback cannot be reviewed.',
      );
    }

    if (
      dto.status !== FeedbackStatus.UNDER_REVIEW &&
      dto.status !== FeedbackStatus.RESPONDED
    ) {
      throw new BadRequestException(
        'Review status must be UNDER_REVIEW or RESPONDED.',
      );
    }

    if (
      dto.status === FeedbackStatus.RESPONDED &&
      !dto.response?.trim()
    ) {
      throw new BadRequestException(
        'A response is required when marking feedback as RESPONDED.',
      );
    }

    const previousStatus = feedback.status;

    feedback.status = dto.status;
    feedback.reviewedById = countyMentorId;
    feedback.reviewedAt = new Date();

    if (dto.response !== undefined) {
      feedback.response = dto.response;
    }

    const saved = await this.feedbackRepository.save(feedback);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: countyMentorId,
      entityType: 'FEEDBACK',
      entityId: feedbackId,
      description: 'Feedback reviewed',
      beforeValues: { status: previousStatus },
      afterValues: { status: saved.status, response: saved.response },
    });

    return saved;
  }

  // --------------------------------------------------
  // CLOSE FEEDBACK
  // --------------------------------------------------

  async closeFeedback(
    feedbackId: string,
    countyMentorId: string,
  ) {
    const feedback = await this.findOneForCounty(
      feedbackId,
      countyMentorId,
    );

    if (feedback.status === FeedbackStatus.CLOSED) {
      throw new BadRequestException(
        'Feedback is already closed.',
      );
    }

    const previousStatus = feedback.status;

    feedback.status = FeedbackStatus.CLOSED;
    feedback.reviewedById = countyMentorId;
    feedback.reviewedAt = new Date();

    const saved = await this.feedbackRepository.save(feedback);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: countyMentorId,
      entityType: 'FEEDBACK',
      entityId: feedbackId,
      description: 'Feedback closed',
      beforeValues: { status: previousStatus },
      afterValues: { status: saved.status },
    });

    return saved;
  }
}
