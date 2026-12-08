
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager } from 'typeorm';

import { UserRoleAssignment } from '../../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { OrganizationLevel } from '../../../shared/user-organization-assignments/enum/organization-level.enum.js';
import { SystemModule } from '../../../shared/rbac/enum/system-module.enum.js';
import { AccountStatus } from '../../../shared/users/enum/users.enum.js';

import { Facility } from '../../../facilities/entities/facility.entity.js';
import { AssessmentTemplate } from '../templates/entities/assessment-template.entity.js';
import { FacilityAssessmentStatus } from './enums/facility-assessment.enum.js';
import { FacilityAssessment } from './entities/facility-assessment.entity/facility-assessment.entity.js';
import { ScoringService } from '../scoring/scoring.service.js';

import { AuditService } from '../../../shared/audit/audit.service.js';
import { AuditAction } from '../../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../../shared/audit/enums/audit-module.enum.js';

@Injectable()
export class FacilityAssessmentsService {
  constructor(
    @InjectRepository(FacilityAssessment)
    private readonly assessmentRepository: Repository<FacilityAssessment>,

    @InjectRepository(Facility)
    private readonly facilityRepository: Repository<Facility>,

    @InjectRepository(AssessmentTemplate)
    private readonly templateRepository: Repository<AssessmentTemplate>,

    private readonly scoringService: ScoringService,

    private readonly dataSource: DataSource,

    private readonly audit: AuditService,
  ) {}

  /**
   * Verify that the authenticated user is an active EmONC Mentor
   * with an active FACILITY assignment for the requested facility.
   *
   * The organizationAssignmentId must be the exact assignment selected
   * by the user. It is not sufficient to have a Mentor role elsewhere.
   *
   * An EntityManager can be supplied when this check is performed
   * inside a transaction.
   */
  async assertMentorFacilityAccess(
    userId: string,
    organizationAssignmentId: string,
    facilityId: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<void> {
    if (!userId || !organizationAssignmentId || !facilityId) {
      throw new ForbiddenException(
        'An authenticated user and active facility assignment are required.',
      );
    }

    const now = new Date();

    const mentorAssignment = await manager
      .getRepository(UserRoleAssignment)
      .createQueryBuilder('roleAssignment')
      .innerJoin('roleAssignment.role', 'role')
      .innerJoin('roleAssignment.user', 'actorUser')
      .innerJoin(
        'roleAssignment.organizationAssignment',
        'organizationAssignment',
      )
      .where('roleAssignment.userId = :userId', { userId })
      .andWhere('actorUser.status = :accountStatus', {
        accountStatus: AccountStatus.ACTIVE,
      })
      .andWhere('role.code = :roleCode', { roleCode: 'MENTOR' })
      .andWhere('role.module = :module', {
        module: SystemModule.EMONC,
      })
      .andWhere('role.isActive = :roleActive', {
        roleActive: true,
      })
      .andWhere(
        'roleAssignment.organizationAssignmentId = :assignmentId',
        { assignmentId: organizationAssignmentId },
      )
      .andWhere('roleAssignment.revokedAt IS NULL')
      .andWhere(
        '(roleAssignment.expiresAt IS NULL OR roleAssignment.expiresAt > :now)',
        { now },
      )
      .andWhere('organizationAssignment.userId = :userId', { userId })
      .andWhere('organizationAssignment.level = :level', {
        level: OrganizationLevel.FACILITY,
      })
      .andWhere('organizationAssignment.facilityId = :facilityId', {
        facilityId,
      })
      .andWhere('organizationAssignment.endDate IS NULL')
      .andWhere('organizationAssignment.startDate <= :now', { now })
      .getOne();

    if (!mentorAssignment) {
      throw new ForbiddenException(
        'You can only access assessments for facilities assigned to you as an active EmONC Mentor.',
      );
    }
  }

  /**
   * Start a draft assessment for a facility assigned to this Mentor.
   */
  async createDraft(
    facilityId: string,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<FacilityAssessment> {
    const facility = await this.facilityRepository.findOne({
      where: { id: facilityId },
    });

    if (!facility) {
      throw new NotFoundException('Facility not found.');
    }

    await this.assertMentorFacilityAccess(
      userId,
      organizationAssignmentId,
      facility.id,
    );

    const template = await this.templateRepository.findOne({
      where: {
        code: 'EMONC_MENTORSHIP_ASSESSMENT',
        isActive: true,
      },
    });

    if (!template) {
      throw new NotFoundException(
        'The active EmONC mentorship assessment template was not found.',
      );
    }

    const assessment = this.assessmentRepository.create({
      facilityId: facility.id,
      templateId: template.id,
      status: FacilityAssessmentStatus.DRAFT,
      startedAt: new Date(),
    });

    const saved = await this.assessmentRepository.save(assessment);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.CREATED,
      actorUserId: userId,
      entityType: 'FACILITY_ASSESSMENT',
      entityId: saved.id,
      description: 'Facility assessment draft created',
      afterValues: {
        facilityId: saved.facilityId,
        templateId: saved.templateId,
        status: saved.status,
      },
    });

    return saved;
  }

  /**
   * Retrieve one assessment, but only for its assigned facility Mentor.
   */
  async findOne(
    id: string,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<FacilityAssessment> {
    const assessment = await this.assessmentRepository.findOne({
      where: { id },
      relations: {
        facility: true,
        template: {
          sections: {
            questions: true,
          },
        },
      },
      order: {
        template: {
          sections: {
            order: 'ASC',
            questions: {
              order: 'ASC',
            },
          },
        },
      },
    });

    if (!assessment) {
      throw new NotFoundException('Facility assessment not found.');
    }

    await this.assertMentorFacilityAccess(
      userId,
      organizationAssignmentId,
      assessment.facilityId,
    );

    return assessment;
  }

  /**
   * Retrieve assessment history for a facility assigned to this Mentor.
   */
  async findByFacility(
    facilityId: string,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<FacilityAssessment[]> {
    const facility = await this.facilityRepository.findOne({
      where: { id: facilityId },
    });

    if (!facility) {
      throw new NotFoundException('Facility not found.');
    }

    await this.assertMentorFacilityAccess(
      userId,
      organizationAssignmentId,
      facility.id,
    );

    return this.assessmentRepository.find({
      where: { facilityId: facility.id },
      relations: {
        template: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }

  /**
   * Delete a draft assessment.
   *
   * Only its assigned active EmONC Mentor may delete it.
   * Submitted and completed assessments cannot be deleted.
   */
  async deleteDraft(
    assessmentId: string,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<{
    message: string;
    assessmentId: string;
  }> {
    return this.dataSource.transaction(async (manager) => {
      const assessment = await manager
        .getRepository(FacilityAssessment)
        .findOne({
          where: { id: assessmentId },
          lock: { mode: 'pessimistic_write' },
        });

      if (!assessment) {
        throw new NotFoundException('Facility assessment not found.');
      }

      if (assessment.status !== FacilityAssessmentStatus.DRAFT) {
        throw new ForbiddenException(
          'Only unfinished draft assessments can be deleted.',
        );
      }

      await this.assertMentorFacilityAccess(
        userId,
        organizationAssignmentId,
        assessment.facilityId,
        manager,
      );

      const result = await manager
        .getRepository(FacilityAssessment)
        .delete({
          id: assessmentId,
          status: FacilityAssessmentStatus.DRAFT,
        });

      if (result.affected !== 1) {
        throw new ForbiddenException(
          'The assessment is no longer an unfinished draft and cannot be deleted.',
        );
      }

      return {
        message: 'Draft facility assessment deleted successfully.',
        assessmentId,
      };
    });
  }

  /**
   * Submit a completed assessment belonging to this Mentor's facility.
   */
  async submitAssessment(
    id: string,
    userId: string,
    organizationAssignmentId: string,
  ) {
    const assessment = await this.assessmentRepository.findOne({
      where: { id },
    });

    if (!assessment) {
      throw new NotFoundException('Facility assessment not found.');
    }

    await this.assertMentorFacilityAccess(
      userId,
      organizationAssignmentId,
      assessment.facilityId,
    );

    if (assessment.status !== FacilityAssessmentStatus.DRAFT) {
      throw new ForbiddenException('Only draft assessments can be submitted.');
    }

    const score = await this.scoringService.calculateOverallScore(id);

    if (!score.isComplete) {
      throw new BadRequestException({
        message:
          'Assessment cannot be submitted because required questions are incomplete or invalid.',
        incompleteSections: score.sections
          .filter((section) => !section.isComplete)
          .map((section) => ({
            sectionId: section.sectionId,
            sectionTitle: section.sectionTitle,
            unansweredRequiredQuestions: section.unansweredRequiredQuestions,
            validationErrors: section.validationErrors,
          })),
      });
    }

    assessment.overallScore = score.percentage;
    assessment.status = FacilityAssessmentStatus.SUBMITTED;
    assessment.submittedAt = new Date();

    const savedAssessment = await this.dataSource.transaction(
      async (manager) => {
        const saved = await manager
          .getRepository(FacilityAssessment)
          .save(assessment);

        // Commits or rolls back together with the submission.
        await this.audit.record(
          {
            module: AuditModule.EMONC,
            action: AuditAction.SUBMITTED,
            actorUserId: userId,
            entityType: 'FACILITY_ASSESSMENT',
            entityId: saved.id,
            description: 'Facility assessment submitted',
            beforeValues: { status: FacilityAssessmentStatus.DRAFT },
            afterValues: {
              status: saved.status,
              overallScore: saved.overallScore,
            },
          },
          manager,
        );

        return saved;
      },
    );

    return {
      assessment: savedAssessment,
      score,
    };
  }
}
