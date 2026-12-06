import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AssessmentResponse } from '../responses/entities/assessment-response.entity.js';
import { FacilityAssessment } from '../facility-assessments/entities/facility-assessment.entity/facility-assessment.entity.js';
import { AssessmentSection } from '../templates/entities/assessment-section.entity.js';
import { AssessmentQuestion } from '../templates/entities/assessment-question.entity.js';

import { ScoringRules } from './scoring-rules.js';

@Injectable()
export class ScoringService {
  private readonly scoringRules = new ScoringRules();

  constructor(
    @InjectRepository(AssessmentResponse)
    private readonly responseRepository: Repository<AssessmentResponse>,

    @InjectRepository(FacilityAssessment)
    private readonly assessmentRepository: Repository<FacilityAssessment>,

    @InjectRepository(AssessmentSection)
    private readonly sectionRepository: Repository<AssessmentSection>,
  ) {}

  /**
   * Calculate the score for a completed questionnaire section.
   */
  async calculateSectionScore(
    facilityAssessmentId: string,
    sectionId: string,
  ) {
    const assessment = await this.assessmentRepository.findOne({
      where: { id: facilityAssessmentId },
    });

    if (!assessment) {
      throw new NotFoundException('Facility assessment not found.');
    }

    const section = await this.sectionRepository.findOne({
      where: {
        id: sectionId,
        templateId: assessment.templateId,
        isActive: true,
      },
      relations: {
        questions: true,
      },
    });

    if (!section) {
      throw new NotFoundException(
        'Assessment section not found for this assessment.',
      );
    }

    const questions = section.questions
      .filter((question) => question.isAnswerable)
      .sort((a, b) => a.order - b.order);

    const responses = await this.responseRepository.find({
      where: {
        facilityAssessmentId,
        question: {
          sectionId,
        },
      },
      relations: {
        question: true,
      },
    });

    const responseMap = new Map(
      responses.map((response) => [
        response.questionId,
        response.answer,
      ]),
    );

    const scoringQuestions = questions.map((question) => ({
      question: this.toScoringQuestion(question),
      answer: responseMap.get(question.id) ?? null,
    }));

    const score = this.scoringRules.scoreSection(scoringQuestions);

    const unansweredRequiredQuestions = questions
      .filter(
        (question) =>
          question.isRequired &&
          !responseMap.has(question.id),
      )
      .map((question) => question.code);

    return {
      facilityAssessmentId,
      sectionId,
      sectionTitle: section.title,
      earnedPoints: score.earnedPoints,
      maxPoints: score.maxPoints,
      percentage: score.percentage,
      isComplete:
        unansweredRequiredQuestions.length === 0 &&
        score.validationErrors.length === 0,
      unansweredRequiredQuestions,
      validationErrors: score.validationErrors,
      questions: score.questions,
    };
  }

  /**
   * Calculate the overall score across all active sections.
   */
  async calculateOverallScore(facilityAssessmentId: string) {
    const assessment = await this.assessmentRepository.findOne({
      where: { id: facilityAssessmentId },
    });

    if (!assessment) {
      throw new NotFoundException('Facility assessment not found.');
    }

    const sections = await this.sectionRepository.find({
      where: {
        templateId: assessment.templateId,
        isActive: true,
      },
      relations: {
        questions: true,
      },
      order: {
        order: 'ASC',
      },
    });

    const sectionScores = [];

    for (const section of sections) {
      sectionScores.push(
        await this.calculateSectionScore(
          facilityAssessmentId,
          section.id,
        ),
      );
    }

    const earnedPoints = sectionScores.reduce(
      (total, section) => total + section.earnedPoints,
      0,
    );

    const maxPoints = sectionScores.reduce(
      (total, section) => total + section.maxPoints,
      0,
    );

    return {
      facilityAssessmentId,
      earnedPoints,
      maxPoints,
      percentage:
        maxPoints > 0
          ? Number(((earnedPoints / maxPoints) * 100).toFixed(2))
          : 0,
      isComplete: sectionScores.every(
        (section) => section.isComplete,
      ),
      sections: sectionScores,
    };
  }

  /**
   * Adapt the actual AssessmentQuestion entity to ScoringRules.
   */
  private toScoringQuestion(question: AssessmentQuestion) {
    const configuration = question.configuration ?? {};
    const nestedConfig = configuration['config'];

    const questionConfig =
      nestedConfig &&
      typeof nestedConfig === 'object' &&
      !Array.isArray(nestedConfig)
        ? (nestedConfig as Record<string, unknown>)
        : {};

    const parts = Array.isArray(questionConfig['parts'])
      ? questionConfig['parts']
      : Array.isArray(configuration['parts'])
        ? configuration['parts']
        : [];

    return {
      id: question.id,
      code: question.code,
      responseType: question.type,
      maxPoints: Number(configuration['maxPoints'] ?? 0),
      config: {
        parts,
      },
    };
  }
}