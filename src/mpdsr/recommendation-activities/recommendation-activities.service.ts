import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import type { EntityManager, Repository } from 'typeorm';

import { AccountStatus } from '../../shared/users/enum/users.enum.js';
import { OrganizationLevel } from '../../shared/user-organization-assignments/enum/organization-level.enum.js';
import { UserRoleAssignment } from '../../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { Case } from '../cases/entities/case.entity.js';
import { CasesService } from '../cases/cases.service.js';
import { CaseRecommendation } from '../recommendations/entities/case-recommendation.entity.js';
import { CaseRecommendationAssignment } from '../recommendation-assignments/entities/case-recommendation-assignment.entity.js';
import { RecommendationAssignmentStatus } from '../recommendation-assignments/enums/recommendation-assignment.enum.js';
import { ApprovalsService } from '../approvals/approvals.service.js';
import { RecommendationEscalationsService } from '../recommendation-escalations/recommendation-escalations.service.js';
import { FileStorageService } from '../../shared/file-storage/file-storage.service.js';

import { RecommendationActivity } from './entities/recommendation-activity.entity.js';
import { RecommendationCompletionSubmission } from './entities/recommendation-completion-submission.entity.js';
import { RecommendationCompletionEvidence } from './entities/recommendation-completion-evidence.entity.js';
import {
  RecommendationCompletionDecision,
  RecommendationCompletionStatus,
} from './enums/recommendation-completion-status.enum.js';
import { CreateRecommendationActivityDto } from './dto/create-recommendation-activity.dto.js';
import { SubmitRecommendationCompletionDto } from './dto/submit-recommendation-completion.dto.js';
import { VerifyRecommendationCompletionDto } from './dto/verify-recommendation-completion.dto.js';
import { RecommendationCompletionSubmissionResponseDto } from './dto/responses/recommendation-completion-submission-response.dto.js';
import { RecommendationActivityResponseDto } from './dto/responses/recommendation-activity-response.dto.js';

import { AuditService } from '../../shared/audit/audit.service.js';
import { AuditAction } from '../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../shared/audit/enums/audit-module.enum.js';

const MAX_EVIDENCE_FILE_SIZE = 10 * 1024 * 1024;

const EVIDENCE_FILE_TYPES = {
  'application/pdf': {
    extension: 'pdf',
    signature: (buffer: Buffer) => buffer.subarray(0, 5).toString() === '%PDF-',
  },
  'image/jpeg': {
    extension: 'jpg',
    signature: (buffer: Buffer) =>
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff,
  },
  'image/png': {
    extension: 'png',
    signature: (buffer: Buffer) =>
      buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
  },
} as const;

type EvidenceContentType = keyof typeof EVIDENCE_FILE_TYPES;

function sanitizeEvidenceFilename(filename: string): string {
  const basename = filename.replace(/\\/g, '/').split('/').pop() ?? '';
  const sanitized = basename.replace(/[\x00-\x1f\x7f]/g, '').trim();

  return sanitized.slice(0, 255) || 'evidence-file';
}

function validateEvidenceFiles(files: Express.Multer.File[]): void {
  // Supporting evidence is optional. Validate strictly whenever files are supplied.
  if (files.length === 0) {
    return;
  }

  if (files.length > 5) {
    throw new BadRequestException(
      'A maximum of 5 evidence files is allowed per submission.',
    );
  }

  for (const file of files) {
    if (!file.buffer || file.size === 0) {
      throw new BadRequestException('Evidence files must not be empty.');
    }

    if (file.size > MAX_EVIDENCE_FILE_SIZE) {
      throw new BadRequestException(
        'Each evidence file must not exceed 10 MB.',
      );
    }

    const type = file.mimetype as EvidenceContentType;
    const definition = EVIDENCE_FILE_TYPES[type];

    if (!definition || !definition.signature(file.buffer)) {
      throw new BadRequestException(
        'Only valid PDF, JPEG and PNG evidence files are allowed.',
      );
    }

    if (file.originalname.length > 255) {
      throw new BadRequestException(
        'Evidence filenames must not exceed 255 characters.',
      );
    }
  }
}

function getNairobiCalendarDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;

  if (!year || !month || !day) {
    throw new BadRequestException('Unable to determine the activity date.');
  }

  return `${year}-${month}-${day}`;
}

@Injectable()
export class RecommendationActivitiesService {
  private readonly logger = new Logger(RecommendationActivitiesService.name);

  constructor(
    @InjectRepository(CaseRecommendationAssignment)
    private readonly assignmentRepository: Repository<CaseRecommendationAssignment>,
    @InjectRepository(RecommendationActivity)
    private readonly activityRepository: Repository<RecommendationActivity>,
    @InjectRepository(RecommendationCompletionSubmission)
    private readonly submissionRepository: Repository<RecommendationCompletionSubmission>,
    @InjectRepository(RecommendationCompletionEvidence)
    private readonly evidenceRepository: Repository<RecommendationCompletionEvidence>,
    private readonly fileStorageService: FileStorageService,
    private readonly casesService: CasesService,
    private readonly recommendationEscalationsService: RecommendationEscalationsService,
    private readonly approvalsService: ApprovalsService,

    private readonly audit: AuditService,
  ) {}

  async createActivity(
    assignmentId: string,
    dto: CreateRecommendationActivityDto,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<RecommendationActivityResponseDto> {
    const context = await this.getAssignmentContext(
      this.assignmentRepository.manager,
      assignmentId,
    );

    await this.assertCaseAccess(
      context.caseRecord.id,
      userId,
      organizationAssignmentId,
    );

    const description = dto.description.trim();

    if (description.length < 3) {
      throw new BadRequestException(
        'Activity description must contain at least 3 non-whitespace characters.',
      );
    }

    return this.assignmentRepository.manager.transaction(async (manager) => {
      const assignment = await this.lockAssignment(manager, assignmentId);

      this.assertAssignedPerson(assignment, userId);
      this.assertActiveAssignment(assignment);

      const pendingCompletion = await manager
        .getRepository(RecommendationCompletionSubmission)
        .findOne({
          where: {
            assignmentId: assignment.id,
            status: RecommendationCompletionStatus.PENDING,
          },
          select: { id: true },
        });

      if (pendingCompletion) {
        throw new ConflictException(
          'An activity cannot be added while a completion submission is awaiting Chair verification. Wait until the submission is returned before recording further activity.',
        );
      }

      const today = getNairobiCalendarDate(new Date());
      const assignmentStartDate = getNairobiCalendarDate(
        assignment.createdAt,
      );

      if (dto.activityDate > today) {
        throw new BadRequestException(
          'Activity date cannot be in the future.',
        );
      }

      if (dto.activityDate < assignmentStartDate) {
        throw new BadRequestException(
          'Activity date cannot be before the recommendation assignment was created.',
        );
      }

      const activity = manager.getRepository(RecommendationActivity).create({
        assignmentId,
        activityDate: dto.activityDate,
        description,
        progressPercentage: dto.progressPercentage ?? null,
        createdBy: userId,
      });

      const savedActivity = await manager
        .getRepository(RecommendationActivity)
        .save(activity);

      return {
        id: savedActivity.id,
        assignmentId: savedActivity.assignmentId,
        activityDate: savedActivity.activityDate,
        description: savedActivity.description,
        progressPercentage: savedActivity.progressPercentage,
        createdBy: savedActivity.createdBy,
        createdAt: savedActivity.createdAt,
      };
    });
  }

  async findActivities(
    assignmentId: string,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<RecommendationActivityResponseDto[]> {
    const context = await this.getAssignmentContext(
      this.assignmentRepository.manager,
      assignmentId,
    );

    await this.assertCaseAccess(
      context.caseRecord.id,
      userId,
      organizationAssignmentId,
    );

    const activities = await this.activityRepository.find({
      where: { assignmentId },
      order: { activityDate: 'ASC', createdAt: 'ASC' },
    });

    return activities.map((activity) => ({
      id: activity.id,
      assignmentId: activity.assignmentId,
      activityDate: activity.activityDate,
      description: activity.description,
      progressPercentage: activity.progressPercentage,
      createdBy: activity.createdBy,
      createdAt: activity.createdAt,
    }));
  }

  async submitCompletion(
    assignmentId: string,
    dto: SubmitRecommendationCompletionDto,
    files: Express.Multer.File[] | undefined,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<RecommendationCompletionSubmissionResponseDto> {
    const context = await this.getAssignmentContext(
      this.assignmentRepository.manager,
      assignmentId,
    );

    await this.assertCaseAccess(
      context.caseRecord.id,
      userId,
      organizationAssignmentId,
    );

    this.assertAssignedPerson(context.assignment, userId);
    this.assertActiveAssignment(context.assignment);

    const evidenceFiles = files ?? [];
    validateEvidenceFiles(evidenceFiles);

    const completionSummary = dto.completionSummary.trim();

    if (completionSummary.length < 10) {
      throw new BadRequestException(
        'Completion summary must contain at least 10 non-whitespace characters.',
      );
    }

    const submissionId = randomUUID();
    const uploadedEvidence: Array<{
      key: string;
      file: Express.Multer.File;
      contentType: EvidenceContentType;
    }> = [];

    let savedSubmission: RecommendationCompletionSubmission;

    try {
      for (const file of evidenceFiles) {
        const contentType = file.mimetype as EvidenceContentType;
        const extension = EVIDENCE_FILE_TYPES[contentType].extension;
        const key = `mpdsr/recommendation-completions/${submissionId}/${randomUUID()}.${extension}`;

        // Track the key before uploading so cleanup can also handle
        // ambiguous provider failures where the object may already exist.
        uploadedEvidence.push({ key, file, contentType });

        await this.fileStorageService.upload({
          key,
          body: file.buffer,
          contentType,
          contentLength: file.size,
        });
      }

      savedSubmission = await this.assignmentRepository.manager.transaction(
        async (manager) => {
          const assignment = await this.lockAssignment(manager, assignmentId);

          this.assertAssignedPerson(assignment, userId);
          this.assertActiveAssignment(assignment);

          const submissionRepository = manager.getRepository(
            RecommendationCompletionSubmission,
          );

          const pendingSubmission = await submissionRepository.findOne({
            where: {
              assignmentId,
              status: RecommendationCompletionStatus.PENDING,
            },
            lock: { mode: 'pessimistic_write' },
          });

          if (pendingSubmission) {
            throw new ConflictException(
              'A completion submission is already awaiting Chair verification.',
            );
          }

          const submission = submissionRepository.create({
            id: submissionId,
            assignmentId,
            completionSummary,
            status: RecommendationCompletionStatus.PENDING,
            submittedBy: userId,
            reviewedBy: null,
            reviewedAt: null,
            reviewRemarks: null,
          });

          const saved = await submissionRepository.save(submission);

          const evidenceRepository = manager.getRepository(
            RecommendationCompletionEvidence,
          );

          if (uploadedEvidence.length > 0) {
            const evidenceRecords = uploadedEvidence.map(
              ({ key, file, contentType }) =>
                evidenceRepository.create({
                  submissionId: saved.id,
                  originalFilename: sanitizeEvidenceFilename(file.originalname),
                  contentType,
                  sizeBytes: file.size,
                  objectKey: key,
                  uploadedBy: userId,
                }),
            );

            await evidenceRepository.save(evidenceRecords);
          }

          await this.audit.record(
            {
              module: AuditModule.MPDSR,
              action: AuditAction.SUBMITTED,
              actorUserId: userId,
              entityType: 'RECOMMENDATION_COMPLETION',
              entityId: saved.id,
              description: 'MPDSR recommendation completion submitted',
              afterValues: { status: saved.status },
              metadata: {
                assignmentId,
                evidenceCount: uploadedEvidence.length,
              },
            },
            manager,
          );

          return saved;
        },
      );
    } catch (error) {
      await Promise.all(
        uploadedEvidence.map(async ({ key }) => {
          try {
            await this.fileStorageService.delete(key);
          } catch (cleanupError) {
            const details =
              cleanupError instanceof Error
                ? cleanupError.stack ?? cleanupError.message
                : String(cleanupError);

            this.logger.error(
              `Failed to clean up completion evidence object after submission failure. submissionId=${submissionId}, objectKey=${key}`,
              details,
            );
          }
        }),
      );

      throw error;
    }

    await this.recommendationEscalationsService.notifyCompletionSubmitted(
      savedSubmission.id,
    );

    const submissionWithEvidence = await this.submissionRepository.findOne({
      where: { id: savedSubmission.id },
      relations: { evidence: true },
    });

    if (!submissionWithEvidence) {
      throw new NotFoundException(
        'The saved completion submission could not be retrieved.',
      );
    }

    return {
      id: submissionWithEvidence.id,
      assignmentId: submissionWithEvidence.assignmentId,
      completionSummary: submissionWithEvidence.completionSummary,
      status: submissionWithEvidence.status,
      submittedBy: submissionWithEvidence.submittedBy,
      submittedAt: submissionWithEvidence.submittedAt,
      reviewedBy: submissionWithEvidence.reviewedBy,
      reviewedAt: submissionWithEvidence.reviewedAt,
      reviewRemarks: submissionWithEvidence.reviewRemarks,
      evidence: (submissionWithEvidence.evidence ?? []).map((item) => ({
        id: item.id,
        originalFilename: item.originalFilename,
        contentType: item.contentType,
        sizeBytes: item.sizeBytes,
        uploadedAt: item.uploadedAt,
      })),
    };
  }

  async findCompletionSubmissions(
    assignmentId: string,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<RecommendationCompletionSubmissionResponseDto[]> {
    const context = await this.getAssignmentContext(
      this.assignmentRepository.manager,
      assignmentId,
    );

    await this.assertCaseAccess(
      context.caseRecord.id,
      userId,
      organizationAssignmentId,
    );

    const submissions = await this.submissionRepository.find({
      where: { assignmentId },
      relations: { evidence: true },
      order: { submittedAt: 'DESC' },
    });

    return submissions.map((submission) => ({
      id: submission.id,
      assignmentId: submission.assignmentId,
      completionSummary: submission.completionSummary,
      status: submission.status,
      submittedBy: submission.submittedBy,
      submittedAt: submission.submittedAt,
      reviewedBy: submission.reviewedBy,
      reviewedAt: submission.reviewedAt,
      reviewRemarks: submission.reviewRemarks,
      evidence: (submission.evidence ?? []).map((item) => ({
        id: item.id,
        originalFilename: item.originalFilename,
        contentType: item.contentType,
        sizeBytes: item.sizeBytes,
        uploadedAt: item.uploadedAt,
      })),
    }));
  }

  async createEvidenceDownloadUrl(
    evidenceId: string,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<{
    id: string;
    originalFilename: string;
    contentType: string;
    sizeBytes: number;
    uploadedAt: Date;
    downloadUrl: string;
  }> {
    const evidence = await this.evidenceRepository.findOne({
      where: { id: evidenceId },
      relations: { submission: true },
    });

    if (!evidence) {
      throw new NotFoundException('Completion evidence was not found.');
    }

    const context = await this.getAssignmentContext(
      this.assignmentRepository.manager,
      evidence.submission.assignmentId,
    );

    await this.assertCaseAccess(
      context.caseRecord.id,
      userId,
      organizationAssignmentId,
    );

    const downloadUrl = await this.fileStorageService.createDownloadUrl(
      evidence.objectKey,
      undefined,
      evidence.originalFilename,
    );

    return {
      id: evidence.id,
      originalFilename: evidence.originalFilename,
      contentType: evidence.contentType,
      sizeBytes: evidence.sizeBytes,
      uploadedAt: evidence.uploadedAt,
      downloadUrl,
    };
  }

  async verifyCompletion(
    submissionId: string,
    dto: VerifyRecommendationCompletionDto,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<RecommendationCompletionSubmissionResponseDto> {
    const savedSubmission = await this.submissionRepository.manager.transaction(async (manager) => {
      const submissionRepository = manager.getRepository(
        RecommendationCompletionSubmission,
      );

      // Read the submission first without locking, only to identify its assignment.
      const initialSubmission = await submissionRepository.findOne({
        where: { id: submissionId },
        select: { id: true, assignmentId: true },
      });

      if (!initialSubmission) {
        throw new NotFoundException(
          'Recommendation completion submission was not found.',
        );
      }

      // Keep the same lock order as submitCompletion(): assignment, then submission.
      const assignment = await this.lockAssignment(
        manager,
        initialSubmission.assignmentId,
      );

      const submission = await submissionRepository
        .createQueryBuilder('submission')
        .setLock('pessimistic_write')
        .where('submission.id = :submissionId', { submissionId })
        .getOne();

      if (!submission) {
        throw new NotFoundException(
          'Recommendation completion submission was not found.',
        );
      }

      if (submission.assignmentId !== assignment.id) {
        throw new ConflictException(
          'The completion submission is no longer linked to the expected assignment.',
        );
      }

      if (submission.status !== RecommendationCompletionStatus.PENDING) {
        throw new ConflictException(
          'Only pending completion submissions can be verified or returned.',
        );
      }

      if (assignment.status !== RecommendationAssignmentStatus.ACTIVE) {
        throw new ConflictException(
          'The recommendation assignment is no longer active.',
        );
      }

      const context = await this.getAssignmentContext(
        manager,
        assignment.id,
      );

      const facilityId =
        context.caseRecord.responsibleFacilityId ??
        context.caseRecord.facilityId;

      if (!facilityId) {
        throw new ConflictException(
          'The case has no responsible facility. A Facility MPDSR Chair cannot be identified.',
        );
      }

      await this.assertCaseAccess(
        context.caseRecord.id,
        userId,
        organizationAssignmentId,
      );

      await this.assertFacilityChair(
        manager,
        userId,
        organizationAssignmentId,
        facilityId,
      );

      if (submission.submittedBy === userId) {
        throw new ForbiddenException(
          'A person cannot verify their own recommendation completion submission.',
        );
      }

      submission.reviewedBy = userId;
      submission.reviewedAt = new Date();

      if (dto.decision === RecommendationCompletionDecision.RETURN) {
        const remarks = dto.remarks.trim();
        if (remarks.length < 3) {
          throw new BadRequestException(
            'Return remarks must contain at least 3 non-whitespace characters.',
          );
        }
        submission.status = RecommendationCompletionStatus.RETURNED;
        submission.reviewRemarks = remarks;

        const savedReturn = await submissionRepository.save(submission);

        await this.audit.record(
          {
            module: AuditModule.MPDSR,
            action: AuditAction.REJECTED,
            actorUserId: userId,
            entityType: 'RECOMMENDATION_COMPLETION',
            entityId: savedReturn.id,
            description: 'MPDSR recommendation completion returned for rework',
            beforeValues: { status: RecommendationCompletionStatus.PENDING },
            afterValues: { status: RecommendationCompletionStatus.RETURNED },
          },
          manager,
        );

        return savedReturn;
      }

      if (dto.decision !== RecommendationCompletionDecision.VERIFY) {
        throw new BadRequestException('Invalid completion verification decision.');
      }

      submission.status = RecommendationCompletionStatus.VERIFIED;
      submission.reviewRemarks = dto.optionalRemarks?.trim() || null;

      const savedSubmission = await submissionRepository.save(submission);

      await this.audit.record(
        {
          module: AuditModule.MPDSR,
          action: AuditAction.APPROVED,
          actorUserId: userId,
          entityType: 'RECOMMENDATION_COMPLETION',
          entityId: savedSubmission.id,
          description: 'MPDSR recommendation completion verified',
          beforeValues: { status: RecommendationCompletionStatus.PENDING },
          afterValues: { status: RecommendationCompletionStatus.VERIFIED },
        },
        manager,
      );

      const previousAssignmentStatus = assignment.status;
      assignment.status = RecommendationAssignmentStatus.COMPLETED;
      await manager.getRepository(CaseRecommendationAssignment).save(assignment);

      await this.audit.record(
        {
          module: AuditModule.MPDSR,
          action: AuditAction.UPDATED,
          actorUserId: userId,
          entityType: 'RECOMMENDATION_ASSIGNMENT',
          entityId: assignment.id,
          description: 'MPDSR recommendation assignment completed',
          beforeValues: { status: previousAssignmentStatus },
          afterValues: { status: RecommendationAssignmentStatus.COMPLETED },
        },
        manager,
      );

      await this.recommendationEscalationsService.resolveOverdueForAssignment(
        manager,
        assignment.id,
        userId,
        'Implementation completion verified by the Facility MPDSR Chair.',
      );

      return savedSubmission;
    });

    if (savedSubmission.status === RecommendationCompletionStatus.RETURNED) {
      await this.recommendationEscalationsService.notifyCompletionReturned(
        savedSubmission.id,
      );
    } else if (
      savedSubmission.status === RecommendationCompletionStatus.VERIFIED
    ) {
      await this.recommendationEscalationsService.notifyCompletionVerified(
        savedSubmission.id,
      );

      // The verification transaction has committed. Recalculate case readiness.
      const context = await this.getAssignmentContext(
        this.assignmentRepository.manager,
        savedSubmission.assignmentId,
      );

      await this.approvalsService.notifyIfReadyForClosure(
        context.caseRecord.id,
      );
    }

    const evidence = await this.evidenceRepository.find({
      where: { submissionId: savedSubmission.id },
      order: { uploadedAt: 'ASC' },
    });

    return {
      id: savedSubmission.id,
      assignmentId: savedSubmission.assignmentId,
      completionSummary: savedSubmission.completionSummary,
      status: savedSubmission.status,
      submittedBy: savedSubmission.submittedBy,
      submittedAt: savedSubmission.submittedAt,
      reviewedBy: savedSubmission.reviewedBy,
      reviewedAt: savedSubmission.reviewedAt,
      reviewRemarks: savedSubmission.reviewRemarks,
      evidence: evidence.map((item) => ({
        id: item.id,
        originalFilename: item.originalFilename,
        contentType: item.contentType,
        sizeBytes: item.sizeBytes,
        uploadedAt: item.uploadedAt,
      })),
    };
  }

  private async getAssignmentContext(
    manager: EntityManager,
    assignmentId: string,
  ): Promise<{
    assignment: CaseRecommendationAssignment;
    recommendation: CaseRecommendation;
    caseRecord: Case;
  }> {
    const assignment = await manager
      .getRepository(CaseRecommendationAssignment)
      .findOne({ where: { id: assignmentId } });

    if (!assignment) {
      throw new NotFoundException('Recommendation assignment was not found.');
    }

    const recommendation = await manager
      .getRepository(CaseRecommendation)
      .findOne({ where: { id: assignment.recommendationId } });

    if (!recommendation) {
      throw new NotFoundException('Recommendation was not found.');
    }

    const caseRecord = await manager
      .getRepository(Case)
      .findOne({ where: { id: recommendation.caseId } });

    if (!caseRecord) {
      throw new NotFoundException('Recommendation case was not found.');
    }

    return { assignment, recommendation, caseRecord };
  }

  private async lockAssignment(
    manager: EntityManager,
    assignmentId: string,
  ): Promise<CaseRecommendationAssignment> {
    const assignment = await manager
      .getRepository(CaseRecommendationAssignment)
      .createQueryBuilder('assignment')
      .setLock('pessimistic_write')
      .where('assignment.id = :assignmentId', { assignmentId })
      .getOne();

    if (!assignment) {
      throw new NotFoundException('Recommendation assignment was not found.');
    }

    return assignment;
  }

  private async assertCaseAccess(
    caseId: string,
    userId: string,
    organizationAssignmentId: string,
  ): Promise<void> {
    if (!organizationAssignmentId) {
      throw new ForbiddenException(
        'An active organisation assignment must be selected.',
      );
    }

    await this.casesService.findOne(
      caseId,
      userId,
      organizationAssignmentId,
    );
  }

  private assertAssignedPerson(
    assignment: CaseRecommendationAssignment,
    userId: string,
  ): void {
    if (assignment.responsibleUserId !== userId) {
      throw new ForbiddenException(
        'Only the currently assigned responsible person can perform this action.',
      );
    }
  }

  private assertActiveAssignment(
    assignment: CaseRecommendationAssignment,
  ): void {
    if (assignment.status !== RecommendationAssignmentStatus.ACTIVE) {
      throw new ConflictException(
        'This action is only allowed for an active recommendation assignment.',
      );
    }
  }

  private async assertFacilityChair(
    manager: EntityManager,
    userId: string,
    organizationAssignmentId: string,
    facilityId: string,
  ): Promise<void> {
    const now = new Date();

    const roleAssignment = await manager
      .getRepository(UserRoleAssignment)
      .createQueryBuilder('roleAssignment')
      .innerJoin('roleAssignment.role', 'role')
      .innerJoin('roleAssignment.user', 'user')
      .innerJoin(
        'roleAssignment.organizationAssignment',
        'organizationAssignment',
      )
      .where('roleAssignment.userId = :userId', { userId })
      .andWhere(
        'roleAssignment.organizationAssignmentId = :organizationAssignmentId',
        { organizationAssignmentId },
      )
      .andWhere('role.code = :roleCode', { roleCode: 'FACILITY_CHAIR' })
      .andWhere('role.isActive = :roleActive', { roleActive: true })
      .andWhere('roleAssignment.revokedAt IS NULL')
      .andWhere(
        '(roleAssignment.expiresAt IS NULL OR roleAssignment.expiresAt > :now)',
        { now },
      )
      .andWhere('user.status = :activeStatus', {
        activeStatus: AccountStatus.ACTIVE,
      })
      .andWhere('user.deletedAt IS NULL')
      .andWhere('organizationAssignment.level = :level', {
        level: OrganizationLevel.FACILITY,
      })
      .andWhere('organizationAssignment.facilityId = :facilityId', {
        facilityId,
      })
      .andWhere('organizationAssignment.endDate IS NULL')
      .andWhere('organizationAssignment.startDate <= :now', { now })
      .getOne();

    if (!roleAssignment) {
      throw new ForbiddenException(
        'Only an active Facility MPDSR Chair assigned to the case responsible facility can verify completion.',
      );
    }
  }
}
