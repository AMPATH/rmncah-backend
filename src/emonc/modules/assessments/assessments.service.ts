
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { ModuleAssessment } from './entities/module-assessment.entity.js';
import { AssessmentQuestion } from './entities/assessment-question.entity.js';
import { AssessmentAttempt } from './entities/assessment-attempt.entity.js';
import { AssessmentAttemptAnswer } from './entities/assessment-attempt-answer.entity.js';

import { Progress } from '../../progress/entities/progress.entity.js';
import { ProgressService } from '../../progress/progress.service.js';

import { ModuleSection } from '../module-sections/entities/module-section.entity.js';

import { CreateModuleAssessmentDto } from './dto/create-module-assessment.dto.js';
import { UpdateModuleAssessmentDto } from './dto/update-module-assessment.dto.js';
import { CreateAssessmentQuestionDto } from './dto/create-assessment-question.dto.js';
import { UpdateAssessmentQuestionDto } from './dto/update-assessment-question.dto.js';

import { AssessmentType } from './enums/assessment-type.enum.js';
import { QuestionType } from './enums/question-type.enum.js';
import { AttemptStatus } from './enums/attempt-status.enum.js';
import { SubmitAssessmentDto } from './dto/submit-assessment-question.dto.js';

import { AuditService } from '../../../shared/audit/audit.service.js';
import { AuditAction } from '../../../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../../../shared/audit/enums/audit-module.enum.js';

@Injectable()
export class AssessmentsService {
  constructor(
    private readonly dataSource: DataSource,

    private readonly progressService: ProgressService,

    @InjectRepository(ModuleAssessment)
    private readonly assessmentRepository: Repository<ModuleAssessment>,

    @InjectRepository(AssessmentQuestion)
    private readonly questionRepository: Repository<AssessmentQuestion>,

    @InjectRepository(AssessmentAttempt)
    private readonly attemptRepository: Repository<AssessmentAttempt>,

    @InjectRepository(AssessmentAttemptAnswer)
    private readonly answerRepository: Repository<AssessmentAttemptAnswer>,

    @InjectRepository(Progress)
    private readonly progressRepository: Repository<Progress>,

    @InjectRepository(ModuleSection)
    private readonly sectionRepository: Repository<ModuleSection>,

    private readonly audit: AuditService,
  ) {}

  // --------------------------------------------------
  // ASSESSMENT MANAGEMENT
  // --------------------------------------------------

  async createAssessment(
    dto: CreateModuleAssessmentDto,
    actorUserId?: string | null,
  ) {
    if (dto.type === AssessmentType.SECTION_QUIZ) {
      if (!dto.moduleSectionId) {
        throw new BadRequestException(
          'A section quiz must be associated with a module section.',
        );
      }

      const section = await this.sectionRepository.findOne({
        where: {
          id: dto.moduleSectionId,
          trainingModuleId: dto.trainingModuleId,
        },
      });

      if (!section) {
        throw new BadRequestException(
          'The selected section does not belong to this training module.',
        );
      }

      const existingQuiz = await this.assessmentRepository.findOne({
        where: {
          moduleSectionId: dto.moduleSectionId,
          type: AssessmentType.SECTION_QUIZ,
        },
      });

      if (existingQuiz) {
        throw new ConflictException(
          'A quiz already exists for this module section.',
        );
      }
    }

    if (dto.type === AssessmentType.FINAL_EXAM) {
      if (dto.moduleSectionId) {
        throw new BadRequestException(
          'A final examination must be associated with the training module, not an individual section.',
        );
      }

      const existingExam = await this.assessmentRepository.findOne({
        where: {
          trainingModuleId: dto.trainingModuleId,
          type: AssessmentType.FINAL_EXAM,
        },
      });

      if (existingExam) {
        throw new ConflictException(
          'A final examination already exists for this training module.',
        );
      }
    }

    const assessment = this.assessmentRepository.create({
      ...dto,
      passMark: dto.passMark ?? 80,
      isPublished: false,
    });

    const saved = await this.assessmentRepository.save(assessment);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.CREATED,
      actorUserId: actorUserId ?? null,
      entityType: 'ASSESSMENT',
      entityId: saved.id,
      description: 'Assessment created',
      afterValues: {
        trainingModuleId: saved.trainingModuleId,
        type: saved.type,
        passMark: saved.passMark,
        isPublished: saved.isPublished,
      },
    });

    return saved;
  }

  async findAllAssessments(trainingModuleId?: string) {
    return this.assessmentRepository.find({
      where: trainingModuleId ? { trainingModuleId } : {},
      relations: {
        questions: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }

  async findAssessmentById(id: string) {
    const assessment = await this.assessmentRepository.findOne({
      where: { id },
      relations: {
        questions: true,
      },
    });

    if (!assessment) {
      throw new NotFoundException('Assessment not found.');
    }

    return assessment;
  }

  async updateAssessment(
    id: string,
    dto: UpdateModuleAssessmentDto,
    actorUserId?: string | null,
  ) {
    const assessment = await this.findAssessmentById(id);

    const attempts = await this.attemptRepository.count({
      where: { assessmentId: id },
    });

    if (attempts > 0) {
      throw new ConflictException(
        'An assessment cannot be modified after attempts have been recorded.',
      );
    }

    const nextType = dto.type ?? assessment.type;
    const nextModuleId =
      dto.trainingModuleId ?? assessment.trainingModuleId;
    const nextSectionId =
      dto.moduleSectionId !== undefined
        ? dto.moduleSectionId
        : assessment.moduleSectionId;

    if (nextType === AssessmentType.SECTION_QUIZ) {
      if (!nextSectionId) {
        throw new BadRequestException(
          'A section quiz must have a module section.',
        );
      }

      const section = await this.sectionRepository.findOne({
        where: {
          id: nextSectionId,
          trainingModuleId: nextModuleId,
        },
      });

      if (!section) {
        throw new BadRequestException(
          'The selected section does not belong to this training module.',
        );
      }
    }

    if (nextType === AssessmentType.FINAL_EXAM && nextSectionId) {
      throw new BadRequestException(
        'A final examination cannot be associated with a module section.',
      );
    }

    const changedKeys = Object.keys(dto);
    const current = assessment as unknown as Record<string, unknown>;
    const previousValues: Record<string, unknown> = {};

    for (const key of changedKeys) {
      previousValues[key] = current[key] ?? null;
    }

    Object.assign(assessment, dto);

    const saved = await this.assessmentRepository.save(assessment);

    const savedValues = saved as unknown as Record<string, unknown>;
    const beforeValues: Record<string, unknown> = {};
    const afterValues: Record<string, unknown> = {};

    for (const key of changedKeys) {
      const next = savedValues[key] ?? null;

      if (JSON.stringify(previousValues[key]) !== JSON.stringify(next)) {
        beforeValues[key] = previousValues[key];
        afterValues[key] = next;
      }
    }

    if (Object.keys(afterValues).length > 0) {
      await this.audit.recordSafe({
        module: AuditModule.EMONC,
        action: AuditAction.UPDATED,
        actorUserId: actorUserId ?? null,
        entityType: 'ASSESSMENT',
        entityId: id,
        description: 'Assessment updated',
        beforeValues,
        afterValues,
      });
    }

    return saved;
  }

  async publishAssessment(id: string, actorUserId?: string | null) {
    const assessment = await this.findAssessmentById(id);

    const activeQuestions = await this.questionRepository.count({
      where: {
        assessmentId: id,
        isActive: true,
      },
    });

    if (activeQuestions === 0) {
      throw new BadRequestException(
        'An assessment must contain at least one active question before publishing.',
      );
    }

    assessment.isPublished = true;

    const saved = await this.assessmentRepository.save(assessment);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: actorUserId ?? null,
      entityType: 'ASSESSMENT',
      entityId: id,
      description: 'Assessment published',
      beforeValues: { isPublished: false },
      afterValues: { isPublished: true },
    });

    return saved;
  }

  async unpublishAssessment(id: string, actorUserId?: string | null) {
    const assessment = await this.findAssessmentById(id);

    const attempts = await this.attemptRepository.count({
      where: { assessmentId: id },
    });

    if (attempts > 0) {
      throw new ConflictException(
        'An assessment with recorded attempts cannot be unpublished.',
      );
    }

    assessment.isPublished = false;

    const saved = await this.assessmentRepository.save(assessment);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: actorUserId ?? null,
      entityType: 'ASSESSMENT',
      entityId: id,
      description: 'Assessment unpublished',
      beforeValues: { isPublished: true },
      afterValues: { isPublished: false },
    });

    return saved;
  }

  // --------------------------------------------------
  // QUESTION MANAGEMENT
  // --------------------------------------------------

  async addQuestion(
    dto: CreateAssessmentQuestionDto,
    actorUserId?: string | null,
  ) {
    const assessment = await this.findAssessmentById(dto.assessmentId);

    if (assessment.isPublished) {
      throw new ConflictException(
        'Unpublish the assessment before adding questions.',
      );
    }

    await this.ensureNoAttempts(dto.assessmentId);

    this.validateQuestion(dto);

    const question = this.questionRepository.create({
      ...dto,
      points: dto.points ?? 1,
      displayOrder: dto.displayOrder ?? 1,
      isActive: true,
    });

    const saved = await this.questionRepository.save(question);

    // Never record correct answers or options in the audit trail.
    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.CREATED,
      actorUserId: actorUserId ?? null,
      entityType: 'ASSESSMENT_QUESTION',
      entityId: saved.id,
      description: 'Assessment question added',
      afterValues: {
        assessmentId: saved.assessmentId,
        type: saved.type,
        points: saved.points,
      },
    });

    return saved;
  }

  async findAssessmentQuestions(assessmentId: string) {
    await this.findAssessmentById(assessmentId);

    const questions = await this.questionRepository.find({
      where: {
        assessmentId,
        isActive: true,
      },
      order: {
        displayOrder: 'ASC',
      },
    });

    // Never return correct answers to the client.
    return questions.map((question) =>
      this.toPublicQuestion(question),
    );
  }

  async updateQuestion(
    id: string,
    dto: UpdateAssessmentQuestionDto,
    actorUserId?: string | null,
  ) {
    const question = await this.questionRepository.findOne({
      where: { id },
    });

    if (!question) {
      throw new NotFoundException('Assessment question not found.');
    }

    const assessment = await this.findAssessmentById(
      question.assessmentId,
    );

    if (assessment.isPublished) {
      throw new ConflictException(
        'Unpublish the assessment before updating questions.',
      );
    }

    await this.ensureNoAttempts(question.assessmentId);

    const merged: {
      type: QuestionType;
      options?: string[];
      correctAnswer: string;
    } = {
      type: dto.type ?? question.type,
      options: dto.options ?? question.options ?? undefined,
      correctAnswer: dto.correctAnswer ?? question.correctAnswer,
    };

    this.validateQuestion(merged);

    Object.assign(question, dto);

    const savedQuestion = await this.questionRepository.save(question);

    // Field names only: values may include correct answers.
    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.UPDATED,
      actorUserId: actorUserId ?? null,
      entityType: 'ASSESSMENT_QUESTION',
      entityId: id,
      description: 'Assessment question updated',
      afterValues: {
        assessmentId: savedQuestion.assessmentId,
        changedFields: Object.keys(dto),
      },
    });

    return this.toPublicQuestion(savedQuestion);
  }

  async removeQuestion(id: string, actorUserId?: string | null) {
    const question = await this.questionRepository.findOne({
      where: { id },
    });

    if (!question) {
      throw new NotFoundException('Assessment question not found.');
    }

    const assessment = await this.findAssessmentById(
      question.assessmentId,
    );

    if (assessment.isPublished) {
      throw new ConflictException(
        'Unpublish the assessment before removing questions.',
      );
    }

    await this.ensureNoAttempts(question.assessmentId);

    question.isActive = false;

    await this.questionRepository.save(question);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.DEACTIVATED,
      actorUserId: actorUserId ?? null,
      entityType: 'ASSESSMENT_QUESTION',
      entityId: id,
      description: 'Assessment question deactivated',
      beforeValues: { isActive: true },
      afterValues: { isActive: false },
    });

    return {
      message: 'Assessment question deactivated successfully.',
    };
  }

  // --------------------------------------------------
  // MENTEE ATTEMPTS
  // --------------------------------------------------

  async startAttempt(
    assessmentId: string,
    menteeId: string,
    assignmentId: string,
  ) {
    const assessment = await this.assessmentRepository.findOne({
      where: {
        id: assessmentId,
        isPublished: true,
      },
    });

    if (!assessment) {
      throw new NotFoundException(
        'Published assessment not found.',
      );
    }

    const progress = await this.progressRepository.findOne({
      where: {
        menteeId,
        assignmentId,
      },
      relations: {
        assignment: true,
      },
    });

    if (!progress) {
      throw new BadRequestException(
        'You do not have learning progress for this cohort module assignment.',
      );
    }

    if (
      progress.assignment.trainingModuleId !==
      assessment.trainingModuleId
    ) {
      throw new BadRequestException(
        'This assessment does not belong to your assigned training module.',
      );
    }

    // A section quiz is available only after its section's
    // written content has been completed and the section is unlocked.
    if (assessment.type === AssessmentType.SECTION_QUIZ) {
      if (!assessment.moduleSectionId) {
        throw new BadRequestException(
          'This section quiz is not associated with a module section.',
        );
      }

      await this.progressService.assertSectionQuizAvailable(
        menteeId,
        progress.id,
        assessment.moduleSectionId,
      );
    }

    // The final examination is available only after all active
    // sections in the assigned module have been completed.
    if (assessment.type === AssessmentType.FINAL_EXAM) {
      await this.progressService.assertExamAvailable(
        menteeId,
        progress.id,
      );
    }

    const activeAttempt = await this.attemptRepository.findOne({
      where: {
        assessmentId,
        menteeId,
        status: AttemptStatus.IN_PROGRESS,
      },
    });

    if (activeAttempt) {
      throw new ConflictException(
        'You already have an unfinished attempt for this assessment.',
      );
    }

    const previousAttempts = await this.attemptRepository.find({
      where: {
        assessmentId,
        menteeId,
      },
      order: {
        attemptNumber: 'DESC',
      },
    });

    const lastAttempt = previousAttempts[0];

    if (lastAttempt?.status === AttemptStatus.PASSED) {
      throw new ConflictException(
        'You have already passed this assessment.',
      );
    }

    const questions = await this.questionRepository.find({
      where: {
        assessmentId,
        isActive: true,
      },
      order: {
        displayOrder: 'ASC',
      },
    });

    if (questions.length === 0) {
      throw new BadRequestException(
        'This assessment has no active questions.',
      );
    }

    const attempt = this.attemptRepository.create({
      assessmentId,
      menteeId,
      progressId: progress.id,
      attemptNumber: (lastAttempt?.attemptNumber ?? 0) + 1,
      score: 0,
      passMark: assessment.passMark,
      status: AttemptStatus.IN_PROGRESS,
      startedAt: new Date(),
    });

    const savedAttempt =
      await this.attemptRepository.save(attempt);

    await this.audit.recordSafe({
      module: AuditModule.EMONC,
      action: AuditAction.CREATED,
      actorUserId: menteeId,
      entityType: 'ASSESSMENT_ATTEMPT',
      entityId: savedAttempt.id,
      description: 'Assessment attempt started',
      afterValues: {
        assessmentId,
        attemptNumber: savedAttempt.attemptNumber,
        status: savedAttempt.status,
      },
    });

    return {
      attempt: savedAttempt,
      assessment: {
        id: assessment.id,
        title: assessment.title,
        description: assessment.description,
        type: assessment.type,
        passMark: assessment.passMark,
      },
      questions: questions.map((question) =>
        this.toPublicQuestion(question),
      ),
    };
  }

  async submitAttempt(
    attemptId: string,
    menteeId: string,
    dto: SubmitAssessmentDto,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const attemptRepository =
        manager.getRepository(AssessmentAttempt);

      const answerRepository =
        manager.getRepository(AssessmentAttemptAnswer);

      const questionRepository =
        manager.getRepository(AssessmentQuestion);

      const attempt = await attemptRepository.findOne({
        where: {
          id: attemptId,
          menteeId,
          status: AttemptStatus.IN_PROGRESS,
        },
      });

      if (!attempt) {
        throw new NotFoundException(
          'Active assessment attempt not found.',
        );
      }

      const questions = await questionRepository.find({
        where: {
          assessmentId: attempt.assessmentId,
          isActive: true,
        },
      });

      if (dto.answers.length !== questions.length) {
        throw new BadRequestException(
          'You must submit an answer for every active question.',
        );
      }

      const submittedQuestionIds = dto.answers.map(
        (answer) => answer.questionId,
      );

      if (
        new Set(submittedQuestionIds).size !==
        submittedQuestionIds.length
      ) {
        throw new BadRequestException(
          'Duplicate question answers are not allowed.',
        );
      }

      const questionMap = new Map(
        questions.map((question) => [question.id, question]),
      );

      let earnedPoints = 0;
      let maximumPoints = 0;

      const answerRecords: AssessmentAttemptAnswer[] = [];

      for (const submitted of dto.answers) {
        const question = questionMap.get(submitted.questionId);

        if (!question) {
          throw new BadRequestException(
            `Question ${submitted.questionId} does not belong to this assessment or is inactive.`,
          );
        }

        const isCorrect =
          this.normalizeAnswer(submitted.answer) ===
          this.normalizeAnswer(question.correctAnswer);

        const points = Number(question.points);

        maximumPoints += points;

        if (isCorrect) {
          earnedPoints += points;
        }

        answerRecords.push(
          answerRepository.create({
            attemptId: attempt.id,
            questionId: question.id,
            submittedAnswer: submitted.answer,
            isCorrect,
            earnedPoints: isCorrect ? points : 0,
            maxPoints: points,
          }),
        );
      }

      if (maximumPoints <= 0) {
        throw new BadRequestException(
          'The assessment has no valid points available.',
        );
      }

      const score = Number(
        ((earnedPoints / maximumPoints) * 100).toFixed(2),
      );

      const passed = score >= Number(attempt.passMark);

      await answerRepository.save(answerRecords);

      attempt.score = score;
      attempt.status = passed
        ? AttemptStatus.PASSED
        : AttemptStatus.FAILED;
      attempt.submittedAt = new Date();

      const savedAttempt =
        await attemptRepository.save(attempt);

      // Commits or rolls back together with the submission.
      await this.audit.record(
        {
          module: AuditModule.EMONC,
          action: AuditAction.SUBMITTED,
          actorUserId: menteeId,
          entityType: 'ASSESSMENT_ATTEMPT',
          entityId: savedAttempt.id,
          description: 'Assessment attempt submitted',
          beforeValues: { status: AttemptStatus.IN_PROGRESS },
          afterValues: {
            assessmentId: savedAttempt.assessmentId,
            attemptNumber: savedAttempt.attemptNumber,
            score: savedAttempt.score,
            passMark: savedAttempt.passMark,
            status: savedAttempt.status,
          },
        },
        manager,
      );

      // Update learning progress only after a passing attempt.
      // This handles both section quizzes and final examinations.
      if (passed) {
        await this.progressService.handleAssessmentPassed(
          manager,
          attempt.assessmentId,
          attempt.progressId,
        );
      }

      return {
        attemptId: savedAttempt.id,
        attemptNumber: savedAttempt.attemptNumber,
        earnedPoints,
        maximumPoints,
        score,
        passMark: Number(savedAttempt.passMark),
        status: savedAttempt.status,
        passed,
        submittedAt: savedAttempt.submittedAt,
        message: passed
          ? 'Congratulations. You have passed this assessment.'
          : 'You did not reach the pass mark. You may retake the assessment.',
      };
    });
  }

  async findMyAttempts(
    assessmentId: string,
    menteeId: string,
  ) {
    const assessment = await this.assessmentRepository.findOne({
      where: { id: assessmentId },
    });

    if (!assessment) {
      throw new NotFoundException('Assessment not found.');
    }

    return this.attemptRepository.find({
      where: {
        assessmentId,
        menteeId,
      },
      relations: {
        answers: true,
      },
      order: {
        attemptNumber: 'DESC',
      },
    });
  }

  // --------------------------------------------------
  // PRIVATE HELPERS
  // --------------------------------------------------

  private validateQuestion(question: {
    type: QuestionType;
    options?: string[];
    correctAnswer: string;
  }) {
    if (question.type === QuestionType.MULTIPLE_CHOICE) {
      if (!question.options || question.options.length < 2) {
        throw new BadRequestException(
          'Multiple-choice questions must have at least two options.',
        );
      }

      if (
        new Set(question.options).size !==
        question.options.length
      ) {
        throw new BadRequestException(
          'Multiple-choice options must be unique.',
        );
      }

      if (!question.options.includes(question.correctAnswer)) {
        throw new BadRequestException(
          'The correct answer must match one of the available options.',
        );
      }
    }

    if (question.type === QuestionType.TRUE_FALSE) {
      const answer = this.normalizeAnswer(
        question.correctAnswer,
      );

      if (answer !== 'TRUE' && answer !== 'FALSE') {
        throw new BadRequestException(
          'A true/false question must have TRUE or FALSE as its correct answer.',
        );
      }
    }
  }

  private normalizeAnswer(answer: string): string {
    return answer.trim().toUpperCase();
  }

  private toPublicQuestion(question: AssessmentQuestion) {
    const {
      correctAnswer: _correctAnswer,
      ...publicQuestion
    } = question;

    return publicQuestion;
  }

  private async ensureNoAttempts(assessmentId: string) {
    const attempts = await this.attemptRepository.count({
      where: { assessmentId },
    });

    if (attempts > 0) {
      throw new ConflictException(
        'Questions cannot be changed after attempts have been recorded.',
      );
    }
  }
}
