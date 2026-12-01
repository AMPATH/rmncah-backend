
export interface ScoringPart {
  key: string;
  label?: string;
  type?: string;
  isScored?: boolean;
  points?: number;
  yesRequires?: string;
}

export interface ScoringQuestion {
  id: string;
  code: string;
  responseType: string;
  maxPoints: number;
  config?: {
    parts?: ScoringPart[];
    [key: string]: unknown;
  } | null;
}

export interface QuestionScore {
  questionId: string;
  questionCode: string;
  earnedPoints: number;
  maxPoints: number;
  isAnswered: boolean;
  validationErrors: string[];
}

export interface SectionQuestionAnswer {
  question: ScoringQuestion;
  answer: unknown;
}

export interface SectionScore {
  earnedPoints: number;
  maxPoints: number;
  percentage: number;
  questions: QuestionScore[];
  validationErrors: string[];
}

export class ScoringRules {
  /**
   * Converts supported YES/NO answer formats to boolean.
   */
  private normalizeYesNo(value: unknown): boolean | null {
    if (typeof value === 'boolean') {
      return value;
    }

    if (typeof value === 'string') {
      const normalized = value.trim().toUpperCase();

      if (normalized === 'YES') return true;
      if (normalized === 'NO') return false;
    }

    return null;
  }

  /**
   * Scores one question using its seeded maxPoints and config.parts.
   */
  scoreQuestion(
    question: ScoringQuestion,
    answer: unknown,
  ): QuestionScore {
    const result: QuestionScore = {
      questionId: question.id,
      questionCode: question.code,
      earnedPoints: 0,
      maxPoints: question.maxPoints ?? 0,
      isAnswered: false,
      validationErrors: [],
    };

    // Questions with zero available points are not scored.
    if (result.maxPoints <= 0) {
      result.maxPoints = 0;
      return result;
    }

    // Composite question: score each configured scored part.
    const scoredParts = question.config?.parts?.filter(
      (part) => part.isScored === true,
    );

    if (scoredParts && scoredParts.length > 0) {
      if (
        typeof answer !== 'object' ||
        answer === null ||
        Array.isArray(answer)
      ) {
        result.validationErrors.push(
          `${question.code}: Expected an object containing the question parts.`,
        );
        return result;
      }

      const answerObject = answer as Record<string, unknown>;
      let answeredParts = 0;

      for (const part of scoredParts) {
        const partAnswer = this.normalizeYesNo(answerObject[part.key]);

        if (partAnswer === null) {
          continue;
        }

        answeredParts++;

        // Check dependencies such as sufficient requiring available.
        if (partAnswer === true && part.yesRequires) {
          const requiredAnswer = this.normalizeYesNo(
            answerObject[part.yesRequires],
          );

          if (requiredAnswer !== true) {
            result.validationErrors.push(
              `${question.code}: "${part.label ?? part.key}" cannot be YES unless "${part.yesRequires}" is YES.`,
            );
            continue;
          }
        }

        if (partAnswer === true) {
          result.earnedPoints += part.points ?? 1;
        }
      }

      result.isAnswered = answeredParts === scoredParts.length;

      return result;
    }

    // Simple YES/NO question.
    const normalizedAnswer = this.normalizeYesNo(answer);

    if (normalizedAnswer === null) {
      return result;
    }

    result.isAnswered = true;
    result.earnedPoints = normalizedAnswer ? 1 : 0;

    return result;
  }

  /**
   * Calculates the score for all questions in a section.
   */
  scoreSection(answers: SectionQuestionAnswer[]): SectionScore {
    const questions = answers.map(({ question, answer }) =>
      this.scoreQuestion(question, answer),
    );

    const earnedPoints = questions.reduce(
      (total, question) => total + question.earnedPoints,
      0,
    );

    const maxPoints = questions.reduce(
      (total, question) => total + question.maxPoints,
      0,
    );

    const validationErrors = questions.flatMap(
      (question) => question.validationErrors,
    );

    return {
      earnedPoints,
      maxPoints,
      percentage:
        maxPoints > 0
          ? Number(((earnedPoints / maxPoints) * 100).toFixed(2))
          : 0,
      questions,
      validationErrors,
    };
  }
}
