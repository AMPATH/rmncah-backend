
import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Finding } from '../findings/entities/finding.entity.js';
import { CreateRecommendationDto } from './dto/create-recommendation.dto.js';
import { UpdateRecommendationDto } from './dto/update-recommendation.dto.js';
import { Recommendation } from './entities/recommendation.entity.js';
import { RecommendationPriority, RecommendationStatus } from './enums/recommendations.enum.js';

@Injectable()
export class RecommendationsService {
  constructor(
    @InjectRepository(Recommendation)
    private readonly recommendationRepository: Repository<Recommendation>,

    @InjectRepository(Finding)
    private readonly findingRepository: Repository<Finding>,
  ) {}

  // Create a recommendation for a finding.
  async create(dto: CreateRecommendationDto): Promise<Recommendation> {
    const finding = await this.findingRepository.findOne({
      where: { id: dto.findingId },
    });

    if (!finding) {
      throw new NotFoundException('Finding not found');
    }

    if (finding.status === 'ADDRESSED') {
      throw new BadRequestException(
        'Cannot create a recommendation for an addressed finding',
      );
    }

    const recommendation = this.recommendationRepository.create({
      findingId: dto.findingId,
      title: dto.title,
      description: dto.description,
      priority: dto.priority ?? RecommendationPriority.MEDIUM,
      status: RecommendationStatus.PENDING,
      targetDate: dto.targetDate
        ? new Date(dto.targetDate)
        : null,
    });

    return this.recommendationRepository.save(recommendation);
  }

  // Get all recommendations for a finding.
  async findByFinding(findingId: string): Promise<Recommendation[]> {
    const finding = await this.findingRepository.findOne({
      where: { id: findingId },
    });

    if (!finding) {
      throw new NotFoundException('Finding not found');
    }

    return this.recommendationRepository.find({
      where: { findingId },
      order: {
        createdAt: 'ASC',
      },
    });
  }

  // Get all recommendations for a facility assessment.
  async findByAssessment(
    facilityAssessmentId: string,
  ): Promise<Recommendation[]> {
    return this.recommendationRepository.find({
      where: {
        finding: {
          facilityAssessmentId,
        },
      },
      relations: {
        finding: true,
      },
      order: {
        createdAt: 'ASC',
      },
    });
  }

  // Get one recommendation.
  async findOne(id: string): Promise<Recommendation> {
    const recommendation = await this.recommendationRepository.findOne({
      where: { id },
      relations: {
        finding: true,
      },
    });

    if (!recommendation) {
      throw new NotFoundException('Recommendation not found');
    }

    return recommendation;
  }

  // Update recommendation details.
  async update(
    id: string,
    dto: UpdateRecommendationDto,
  ): Promise<Recommendation> {
    const recommendation = await this.findOne(id);

    if (dto.title !== undefined) {
      recommendation.title = dto.title;
    }

    if (dto.description !== undefined) {
      recommendation.description = dto.description;
    }

    if (dto.priority !== undefined) {
      recommendation.priority = dto.priority;
    }

    if (dto.targetDate !== undefined) {
      recommendation.targetDate = dto.targetDate
        ? new Date(dto.targetDate)
        : null;
    }

    return this.recommendationRepository.save(recommendation);
  }

  // Update recommendation status.
  async updateStatus(
    id: string,
    status: RecommendationStatus,
  ): Promise<Recommendation> {
    const recommendation = await this.findOne(id);

    recommendation.status = status;

    return this.recommendationRepository.save(recommendation);
  }
}
