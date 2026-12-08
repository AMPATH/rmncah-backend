import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { CasesService } from '../cases/cases.service.js';
import { Case } from '../cases/entities/case.entity.js';
import { CaseStatusHistory } from '../cases/entities/case-status-history.entity.js';
import { CaseContributingFactor } from '../cases/entities/case-contributing-factor.entity.js';
import { ContributingFactor } from '../contributing-factors/entities/contributing-factor.entity.js';
import { MaternalCaseDetail } from '../cases/entities/maternal-case-detail.entity.js';
import { PerinatalCaseDetail } from '../cases/entities/perinatal-case-detail.entity.js';
import { CaseStatus, CaseType } from '../cases/enums/case.enum.js';
import { CaseRecommendation } from '../recommendations/entities/case-recommendation.entity.js';
import { CaseRecommendationSource } from '../recommendations/enums/case-recommendation.enum.js';
import { CaseContributingFactorSource } from '../cases/enums/case-contributing-factor.enum.js';
import { CaseReview } from './entities/case-review.entity.js';
import { CaseReviewChange } from './entities/case-review-change.entity.js';
import {
  CaseReviewChangeAction,
  CaseReviewChangeItemType,
} from './enums/case-review-change.enum.js';
import { ReviewCaseCauseDto } from './dto/review-case-cause.dto.js';
import { ReviewCaseContributingFactorsDto } from './dto/review-case-contributing-factors.dto.js';
import {
  CaseRecommendationReviewAction,
  ReviewCaseRecommendationDto,
} from './dto/review-case-recommendation.dto.js';

import { AuditService } from '../../shared/audit/audit.service.js';
import { AuditAction } from '../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../shared/audit/enums/audit-module.enum.js';

@Injectable()
export class ReviewsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly casesService: CasesService,

    private readonly audit: AuditService,
  ) {}

  async startReview(caseId: string, userId: string, assignmentId: string) {
    // Reuse the existing assignment-scoped case access check.
    await this.casesService.findOne(caseId, userId, assignmentId);

    return this.dataSource.transaction(async (manager) => {
      const caseRecord = await manager
        .getRepository(Case)
        .createQueryBuilder('case')
        .setLock('pessimistic_write')
        .where('case.id = :caseId', { caseId })
        .getOne();

      if (!caseRecord) {
        throw new NotFoundException(`Case with ID ${caseId} was not found.`);
      }

      await this.assertReviewingFacilityChair(
        manager,
        caseRecord,
        userId,
        assignmentId,
      );

      if (caseRecord.status !== CaseStatus.NOTIFIED) {
        throw new ConflictException(
          `A review cannot be started while the case is ${caseRecord.status}.`,
        );
      }

      const reviewRepository = manager.getRepository(CaseReview);
      const existingReview = await reviewRepository.findOne({
        where: { caseId },
      });

      if (existingReview) {
        throw new ConflictException(
          'A review record already exists for this case.',
        );
      }

      // Every active contributing factor selected by the reporter
      // must have at least one active recommendation before review starts.
      const factorWithoutRecommendation = await manager
        .getRepository(CaseContributingFactor)
        .createQueryBuilder('factor')
        .leftJoin(
          CaseRecommendation,
          'recommendation',
          'recommendation.caseContributingFactorId = factor.id AND recommendation.isActive = :recommendationActive',
          { recommendationActive: true },
        )
        .where('factor.caseId = :caseId', { caseId })
        .andWhere('factor.reporterSelected = :reporterSelected', {
          reporterSelected: true,
        })
        .andWhere('factor.isActive = :factorActive', {
          factorActive: true,
        })
        .andWhere('recommendation.id IS NULL')
        .getOne();

      if (factorWithoutRecommendation) {
        throw new ConflictException(
          'Every contributing factor selected by the reporter must have at least one active recommendation before the review can start.',
        );
      }

      const reviewDateParts = new Intl.DateTimeFormat('en', {
        timeZone: 'Africa/Nairobi',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(new Date());

      const reviewDateValues = Object.fromEntries(
        reviewDateParts.map(({ type, value }) => [type, value]),
      );

      const reviewDate =
        `${reviewDateValues['year']}-${reviewDateValues['month']}-${reviewDateValues['day']}`;

      const review = reviewRepository.create({
        caseId,
        reviewedBy: userId,
        reviewDate,
      });

      const savedReview = await reviewRepository.save(review);

      const previousStatus = caseRecord.status;
      caseRecord.status = CaseStatus.UNDER_REVIEW;
      await manager.getRepository(Case).save(caseRecord);

      await manager.getRepository(CaseStatusHistory).save(
        manager.getRepository(CaseStatusHistory).create({
          caseId,
          fromStatus: previousStatus,
          toStatus: CaseStatus.UNDER_REVIEW,
          changedBy: userId,
          reason: 'Facility MPDSR case review started.',
          remarks: null,
        }),
      );

      await this.audit.record(
        {
          module: AuditModule.MPDSR,
          action: AuditAction.UPDATED,
          actorUserId: userId,
          entityType: 'CASE',
          entityId: caseId,
          description: 'MPDSR case review started',
          beforeValues: { status: previousStatus },
          afterValues: { status: CaseStatus.UNDER_REVIEW },
          metadata: { reviewId: savedReview.id },
        },
        manager,
      );

      return savedReview;
    });
  }

  async findOne(caseId: string, userId: string, assignmentId: string) {
    const caseRecord = await this.casesService.findOne(
      caseId,
      userId,
      assignmentId,
    );

    const review = await this.dataSource.getRepository(CaseReview).findOne({
      where: { caseId },
      relations: {
        reviewer: true,
      },
    });

    if (!review) {
      throw new NotFoundException(
        `No review has been started for case ${caseId}.`,
      );
    }

    // Return every factor so the Chair can see reporter selections,
    // deselections, Chair additions, and review decisions.
    const contributingFactors = await this.dataSource
      .getRepository(CaseContributingFactor)
      .find({
        where: { caseId },
        relations: {
          contributingFactor: true,
        },
        order: {
          createdAt: 'ASC',
        },
      });

    // Recommendations are retrieved independently of factor selection/status.
    // This preserves visibility of recommendations linked to removed factors.
    const recommendations = await this.dataSource
      .getRepository(CaseRecommendation)
      .find({
        where: { caseId },
        relations: {
          caseContributingFactor: {
            contributingFactor: true,
          },
        },
        order: {
          createdAt: 'ASC',
        },
      });

    return {
      review,
      case: caseRecord,
      contributingFactors,
      recommendations,
    };
  }


  async reviewContributingFactors(
    caseId: string,
    dto: ReviewCaseContributingFactorsDto,
    userId: string,
    assignmentId: string,
  ) {
    await this.casesService.findOne(caseId, userId, assignmentId);

    return this.dataSource.transaction(async (manager) => {
      const caseRecord = await manager.getRepository(Case).findOne({
        where: { id: caseId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!caseRecord) {
        throw new NotFoundException('Case not found.');
      }

      await this.assertReviewingFacilityChair(
        manager,
        caseRecord,
        userId,
        assignmentId,
      );

      if (caseRecord.status !== CaseStatus.UNDER_REVIEW) {
        throw new ConflictException(
          'Contributing factors can only be updated while the case is under review.',
        );
      }

      const review = await manager.getRepository(CaseReview).findOne({
        where: { caseId },
      });

      if (!review) {
        throw new ConflictException(
          'A case review must be started before reviewing contributing factors.',
        );
      }

      const selectedIds = dto.contributingFactorIds;

      if (
        !Array.isArray(selectedIds) ||
        selectedIds.length === 0 ||
        new Set(selectedIds).size !== selectedIds.length
      ) {
        throw new BadRequestException(
          'Select at least one unique contributing factor.',
        );
      }

      const catalogueFactors = await manager
        .getRepository(ContributingFactor)
        .find({
          where: selectedIds.map((id) => ({ id, isActive: true })),
        });

      if (catalogueFactors.length !== selectedIds.length) {
        throw new BadRequestException(
          'One or more selected contributing factors are invalid or inactive.',
        );
      }

      const caseFactorRepository =
        manager.getRepository(CaseContributingFactor);
      const changeRepository = manager.getRepository(CaseReviewChange);
      const recommendationRepository =
        manager.getRepository(CaseRecommendation);

      const existingFactors = await caseFactorRepository.find({
        where: { caseId },
        relations: { contributingFactor: true },
      });

      const existingByCatalogueId = new Map(
        existingFactors.map((factor) => [
          factor.contributingFactorId,
          factor,
        ]),
      );

      const selectedIdSet = new Set(selectedIds);

      const omittedChairFactors = existingFactors.filter(
        (factor) =>
          factor.isActive &&
          factor.source === CaseContributingFactorSource.CHAIR &&
          !selectedIdSet.has(factor.contributingFactorId),
      );

      if (omittedChairFactors.length > 0) {
        throw new ConflictException(
          'Contributing factors added by the Chair cannot be removed.',
        );
      }

      for (const factor of existingFactors) {
        if (
          !factor.isActive ||
          factor.source !== CaseContributingFactorSource.REPORTER ||
          !factor.reporterSelected ||
          selectedIdSet.has(factor.contributingFactorId)
        ) {
          continue;
        }

        const previousValue = {
          id: factor.id,
          contributingFactorId: factor.contributingFactorId,
          source: factor.source,
          reporterSelected: factor.reporterSelected,
          isActive: factor.isActive,
        };

        factor.isActive = false;
        await caseFactorRepository.save(factor);

        await changeRepository.save(
          changeRepository.create({
            caseReviewId: review.id,
            itemType: CaseReviewChangeItemType.CONTRIBUTING_FACTOR,
            itemId: factor.id,
            action: CaseReviewChangeAction.REMOVED,
            previousValue,
            newValue: { ...previousValue, isActive: false },
            changedBy: userId,
            remarks: dto.remarks ?? null,
          }),
        );

        const linkedRecommendations =
          await recommendationRepository.find({
            where: {
              caseContributingFactorId: factor.id,
              isActive: true,
            },
          });

        for (const recommendation of linkedRecommendations) {
          const previousRecommendationValue = {
            id: recommendation.id,
            caseContributingFactorId:
              recommendation.caseContributingFactorId,
            source: recommendation.source,
            isActive: recommendation.isActive,
          };

          recommendation.isActive = false;
          await recommendationRepository.save(recommendation);

          await changeRepository.save(
            changeRepository.create({
              caseReviewId: review.id,
              itemType: CaseReviewChangeItemType.RECOMMENDATION,
              itemId: recommendation.id,
              action: CaseReviewChangeAction.REMOVED,
              previousValue: previousRecommendationValue,
              newValue: {
                ...previousRecommendationValue,
                isActive: false,
              },
              changedBy: userId,
              remarks:
                dto.remarks ??
                'Deactivated because the linked contributing factor was removed.',
            }),
          );
        }
      }

      for (const contributingFactorId of selectedIds) {
        const existing = existingByCatalogueId.get(contributingFactorId);

        if (existing?.isActive) {
          continue;
        }

        if (existing) {
          const previousValue = {
            id: existing.id,
            contributingFactorId: existing.contributingFactorId,
            source: existing.source,
            reporterSelected: existing.reporterSelected,
            isActive: existing.isActive,
          };

          existing.source = CaseContributingFactorSource.CHAIR;
          existing.reporterSelected = false;
          existing.isActive = true;
          existing.contributingFactor =
            catalogueFactors.find(
              (factor) => factor.id === contributingFactorId,
            )!;

          await caseFactorRepository.save(existing);

          await changeRepository.save(
            changeRepository.create({
              caseReviewId: review.id,
              itemType: CaseReviewChangeItemType.CONTRIBUTING_FACTOR,
              itemId: existing.id,
              action: CaseReviewChangeAction.ADDED,
              previousValue,
              newValue: {
                id: existing.id,
                contributingFactorId,
                factorCode: existing.contributingFactor.code,
                factorName: existing.contributingFactor.name,
                delayLevel: existing.contributingFactor.delayLevel,
                source: existing.source,
                reporterSelected: existing.reporterSelected,
                isActive: existing.isActive,
              },
              changedBy: userId,
              remarks: dto.remarks ?? null,
            }),
          );

          continue;
        }

        const catalogueFactor = catalogueFactors.find(
          (factor) => factor.id === contributingFactorId,
        )!;

        const newCaseFactor = caseFactorRepository.create({
          caseId,
          contributingFactorId,
          reporterSelected: false,
          source: CaseContributingFactorSource.CHAIR,
          isActive: true,
          contributingFactor: catalogueFactor,
        });

        const savedCaseFactor =
          await caseFactorRepository.save(newCaseFactor);

        await changeRepository.save(
          changeRepository.create({
            caseReviewId: review.id,
            itemType: CaseReviewChangeItemType.CONTRIBUTING_FACTOR,
            itemId: savedCaseFactor.id,
            action: CaseReviewChangeAction.ADDED,
            previousValue: null,
            newValue: {
              id: savedCaseFactor.id,
              contributingFactorId,
              factorCode: catalogueFactor.code,
              factorName: catalogueFactor.name,
              delayLevel: catalogueFactor.delayLevel,
              source: savedCaseFactor.source,
              reporterSelected: savedCaseFactor.reporterSelected,
              isActive: savedCaseFactor.isActive,
            },
            changedBy: userId,
            remarks: dto.remarks ?? null,
          }),
        );
      }

      return caseFactorRepository.find({
        where: { caseId, isActive: true },
        relations: { contributingFactor: true },
        order: { createdAt: 'ASC' },
      });
    });
  }

  async reviewRecommendation(
    caseId: string,
    dto: ReviewCaseRecommendationDto,
    userId: string,
    assignmentId: string,
  ) {
    await this.casesService.findOne(caseId, userId, assignmentId);

    return this.dataSource.transaction(async (manager) => {
      const caseRecord = await manager
        .getRepository(Case)
        .createQueryBuilder('case')
        .setLock('pessimistic_write')
        .where('case.id = :caseId', { caseId })
        .getOne();

      if (!caseRecord) {
        throw new NotFoundException(`Case with ID ${caseId} was not found.`);
      }

      await this.assertReviewingFacilityChair(
        manager,
        caseRecord,
        userId,
        assignmentId,
      );

      if (caseRecord.status !== CaseStatus.UNDER_REVIEW) {
        throw new ConflictException(
          'Recommendations can only be reviewed while the case is under review.',
        );
      }

      const review = await manager.getRepository(CaseReview).findOne({
        where: { caseId },
      });

      if (!review) {
        throw new NotFoundException(
          `No review has been started for case ${caseId}.`,
        );
      }

      const recommendationRepository =
        manager.getRepository(CaseRecommendation);

      let recommendation: CaseRecommendation;
      let action: CaseReviewChangeAction;
      let previousValue: Record<string, unknown> | null = null;

      if (dto.action === CaseRecommendationReviewAction.ADD) {
        if (
          dto.caseRecommendationId ||
          !dto.caseContributingFactorId ||
          !dto.recommendation?.trim()
        ) {
          throw new BadRequestException(
            'ADD requires caseContributingFactorId and recommendation only.',
          );
        }

        const caseFactor = await manager
          .getRepository(CaseContributingFactor)
          .findOne({
            where: {
              id: dto.caseContributingFactorId,
              caseId,
              isActive: true,
            },
          });

        if (!caseFactor) {
          throw new NotFoundException(
            'An active contributing factor was not found for this case.',
          );
        }

        recommendation = recommendationRepository.create({
          caseId,
          caseContributingFactorId: caseFactor.id,
          recommendation: dto.recommendation.trim(),
          source: CaseRecommendationSource.CHAIR,
          isActive: true,
        });

        recommendation = await recommendationRepository.save(recommendation);
        action = CaseReviewChangeAction.ADDED;
      } else {
        if (!dto.caseRecommendationId || dto.caseContributingFactorId) {
          throw new BadRequestException(
            'EDIT and REMOVE require caseRecommendationId only.',
          );
        }

        if (
          dto.action === CaseRecommendationReviewAction.EDIT &&
          !dto.recommendation?.trim()
        ) {
          throw new BadRequestException(
            'EDIT requires updated recommendation wording.',
          );
        }

        if (
          dto.action !== CaseRecommendationReviewAction.EDIT &&
          dto.recommendation !== undefined
        ) {
          throw new BadRequestException(
            'Updated recommendation wording is only accepted with EDIT.',
          );
        }

        const existing = await recommendationRepository.findOne({
          where: {
            id: dto.caseRecommendationId,
            caseId,
          },
        });

        if (!existing) {
          throw new NotFoundException(
            'The recommendation was not found for this case.',
          );
        }

        if (!existing.isActive) {
          throw new ConflictException(
            'This recommendation has already been removed.',
          );
        }

        previousValue = {
          id: existing.id,
          caseContributingFactorId: existing.caseContributingFactorId,
          recommendation: existing.recommendation,
          source: existing.source,
          isActive: existing.isActive,
        };

        recommendation = existing;

        if (dto.action === CaseRecommendationReviewAction.EDIT) {
          const caseFactor = await manager
            .getRepository(CaseContributingFactor)
            .findOne({
              where: {
                id: existing.caseContributingFactorId,
                caseId,
                isActive: true,
              },
            });

          if (!caseFactor) {
            throw new ConflictException(
              'A recommendation can only be edited while its contributing factor is active.',
            );
          }

          recommendation.recommendation = dto.recommendation!.trim();
          action = CaseReviewChangeAction.CHANGED;
        } else if (dto.action === CaseRecommendationReviewAction.REMOVE) {
          recommendation.isActive = false;
          action = CaseReviewChangeAction.REMOVED;
        } else {
          throw new BadRequestException(
            'Unsupported recommendation review action.',
          );
        }

        recommendation = await recommendationRepository.save(recommendation);
      }

      const newValue = {
        id: recommendation.id,
        caseContributingFactorId: recommendation.caseContributingFactorId,
        recommendation: recommendation.recommendation,
        source: recommendation.source,
        isActive: recommendation.isActive,
      };


      await manager.getRepository(CaseReviewChange).save(
        manager.getRepository(CaseReviewChange).create({
          caseReviewId: review.id,
          itemType: CaseReviewChangeItemType.RECOMMENDATION,
          itemId: recommendation.id,
          action,
          previousValue,
          newValue,
          changedBy: userId,
          remarks: dto.remarks ?? null,
        }),
      );

      return {
        recommendation,
        action,
      };
    });
  }

  async reviewCause(
    caseId: string,
    dto: ReviewCaseCauseDto,
    userId: string,
    assignmentId: string,
  ) {
    // Reuse the existing assignment-scoped case access check.
    await this.casesService.findOne(caseId, userId, assignmentId);

    return this.dataSource.transaction(async (manager) => {
      const caseRecord = await manager
        .getRepository(Case)
        .createQueryBuilder('case')
        .setLock('pessimistic_write')
        .where('case.id = :caseId', { caseId })
        .getOne();

      if (!caseRecord) {
        throw new NotFoundException(`Case with ID ${caseId} was not found.`);
      }

      await this.assertReviewingFacilityChair(
        manager,
        caseRecord,
        userId,
        assignmentId,
      );

      if (caseRecord.status !== CaseStatus.UNDER_REVIEW) {
        throw new ConflictException(
          'The cause can only be reviewed while the case is under review.',
        );
      }

      if (caseRecord.caseType === CaseType.NEAR_MISS) {
        throw new BadRequestException(
          'Cause-of-death review does not apply to near-miss cases.',
        );
      }

      const reviewRepository = manager.getRepository(CaseReview);
      const review = await reviewRepository.findOne({
        where: { caseId },
      });

      if (!review) {
        throw new NotFoundException(
          `No review has been started for case ${caseId}.`,
        );
      }

      let detail: MaternalCaseDetail | PerinatalCaseDetail | null;

      if (caseRecord.caseType === CaseType.MATERNAL) {
        detail = await manager.getRepository(MaternalCaseDetail).findOne({
          where: { caseId },
        });
      } else {
        detail = await manager.getRepository(PerinatalCaseDetail).findOne({
          where: { caseId },
        });
      }

      if (!detail) {
        throw new NotFoundException(
          `The case details required for cause review were not found.`,
        );
      }

      const selectedCauseId = dto.causeId;

      await this.casesService.validateCauseForReview(
        caseRecord.caseType,
        selectedCauseId,
        manager,
      );

      const previousValue = {
        provisionalCauseId: detail.provisionalCauseId,
        finalCauseId: detail.finalCauseId,
      };

      if (detail.finalCauseId === selectedCauseId) {
        throw new ConflictException(
          'This cause is already recorded as the final cause.',
        );
      }

      const action = CaseReviewChangeAction.CHANGED;

      detail.finalCauseId = selectedCauseId;


      if (caseRecord.caseType === CaseType.MATERNAL) {
        await manager
          .getRepository(MaternalCaseDetail)
          .save(detail as MaternalCaseDetail);
      } else {
        await manager
          .getRepository(PerinatalCaseDetail)
          .save(detail as PerinatalCaseDetail);
      }


      await manager.getRepository(CaseReviewChange).save(
        manager.getRepository(CaseReviewChange).create({
          caseReviewId: review.id,
          itemType: CaseReviewChangeItemType.CAUSE,
          itemId: null,
          action,
          previousValue,
          newValue: {
            provisionalCauseId: detail.provisionalCauseId,
            finalCauseId: selectedCauseId,
          },
          changedBy: userId,
          remarks: dto.remarks ?? null,
        }),
      );

      return {
        review,
        cause: {
          provisionalCauseId: detail.provisionalCauseId,
          finalCauseId: selectedCauseId,
        },
      };
    });
  }

  async finalize(caseId: string, userId: string, assignmentId: string) {
    await this.casesService.findOne(caseId, userId, assignmentId);

    return this.dataSource.transaction(async (manager) => {
      const caseRecord = await manager
        .getRepository(Case)
        .createQueryBuilder('case')
        .setLock('pessimistic_write')
        .where('case.id = :caseId', { caseId })
        .getOne();

      if (!caseRecord) {
        throw new NotFoundException(`Case with ID ${caseId} was not found.`);
      }

      await this.assertReviewingFacilityChair(
        manager,
        caseRecord,
        userId,
        assignmentId,
      );

      if (caseRecord.status !== CaseStatus.UNDER_REVIEW) {
        throw new ConflictException(
          'Only a case under review can be finalized.',
        );
      }

      const review = await manager.getRepository(CaseReview).findOne({
        where: { caseId },
      });

      if (!review) {
        throw new NotFoundException(
          `No review has been started for case ${caseId}.`,
        );
      }


      // An active recommendation must always belong to an active factor.
      const recommendationWithInactiveFactor = await manager
        .getRepository(CaseRecommendation)
        .createQueryBuilder('recommendation')
        .innerJoin('recommendation.caseContributingFactor', 'factor')
        .where('recommendation.caseId = :caseId', { caseId })
        .andWhere('recommendation.isActive = :recommendationActive', {
          recommendationActive: true,
        })
        .andWhere('factor.isActive = :factorActive', {
          factorActive: false,
        })
        .getOne();

      if (recommendationWithInactiveFactor) {
        throw new ConflictException(
          'An active recommendation is linked to an inactive contributing factor. Remove or correct that recommendation before finalizing the review.',
        );
      }

      const activeFactorCount = await manager
        .getRepository(CaseContributingFactor)
        .count({
          where: {
            caseId,
            isActive: true,
          },
        });

      if (activeFactorCount === 0) {
        throw new ConflictException(
          'At least one active contributing factor is required before finalizing the review.',
        );
      }

      const factorWithoutRecommendation = await manager
        .getRepository(CaseContributingFactor)
        .createQueryBuilder('factor')
        .leftJoin(
          CaseRecommendation,
          'recommendation',
          'recommendation.caseContributingFactorId = factor.id AND recommendation.isActive = :recommendationActive',
          { recommendationActive: true },
        )
        .where('factor.caseId = :caseId', { caseId })
        .andWhere('factor.isActive = :factorActive', { factorActive: true })
        .andWhere('recommendation.id IS NULL')
        .getOne();

      if (factorWithoutRecommendation) {
        throw new ConflictException(
          'Every active contributing factor must have at least one active recommendation before the review can be finalized.',
        );
      }


      if (caseRecord.caseType !== CaseType.NEAR_MISS) {
        const detailRepository =
          caseRecord.caseType === CaseType.MATERNAL
            ? manager.getRepository(MaternalCaseDetail)
            : manager.getRepository(PerinatalCaseDetail);
        const detail = await detailRepository.findOne({ where: { caseId } });

        if (!detail?.finalCauseId) {
          throw new ConflictException(
            'A final cause of death must be recorded before finalizing the review.',
          );
        }
      }

      const previousStatus = caseRecord.status;
      caseRecord.status = CaseStatus.REVIEW_COMPLETED;
      await manager.getRepository(Case).save(caseRecord);

      await manager.getRepository(CaseStatusHistory).save(
        manager.getRepository(CaseStatusHistory).create({
          caseId,
          fromStatus: previousStatus,
          toStatus: CaseStatus.REVIEW_COMPLETED,
          changedBy: userId,
          reason: 'Facility MPDSR case review finalized.',
          remarks: null,
        }),
      );

      await this.audit.record(
        {
          module: AuditModule.MPDSR,
          action: AuditAction.UPDATED,
          actorUserId: userId,
          entityType: 'CASE',
          entityId: caseId,
          description: 'MPDSR case review finalized',
          beforeValues: { status: previousStatus },
          afterValues: { status: CaseStatus.REVIEW_COMPLETED },
          metadata: { reviewId: review.id },
        },
        manager,
      );

      return review;
    });
  }

  private async assertReviewingFacilityChair(
    manager: EntityManager,
    caseRecord: Case,
    userId: string,
    assignmentId: string,
  ): Promise<void> {
    const facilityId =
      caseRecord.responsibleFacilityId ?? caseRecord.facilityId;

    if (!facilityId) {
      throw new ConflictException(
        'The case has no responsible facility. A Facility MPDSR Chair cannot be identified.',
      );
    }

    await this.casesService.assertFacilityChair(
      manager,
      userId,
      assignmentId,
      facilityId,
    );
  }
}
