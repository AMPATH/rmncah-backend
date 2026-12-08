import { BadRequestException } from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';

import { ResponsesService } from './responses.service.js';
import { SaveSectionResponsesDto } from './dto/save-section-responses.dto.js';
import { AssessmentResponse } from './entities/assessment-response.entity.js';
import { FacilityAssessment } from '../facility-assessments/entities/facility-assessment.entity/facility-assessment.entity.js';
import { AssessmentSection } from '../templates/entities/assessment-section.entity.js';
import { AssessmentQuestion } from '../templates/entities/assessment-question.entity.js';
import { ScoringService } from '../scoring/scoring.service.js';
import { FindingsService } from '../findings/findings.service.js';
import { FacilityAssessmentsService } from '../facility-assessments/facility-assessments.service.js';

describe('ResponsesService', () => {
  const assessmentRepository = {
    findOne: vi.fn(),
  };

  const sectionRepository = {
    findOne: vi.fn(),
  };

  const questionRepository = {
    find: vi.fn(),
  };

  const responseRepository = {
    find: vi.fn(),
  };

  const facilityAssessmentsService = {
    assertMentorFacilityAccess: vi.fn(),
  };

  const scoringService = {
    calculateSectionScore: vi.fn(),
  };

  const findingsService = {
    generateAutomaticFindings: vi.fn(),
  };

  const dataSource = {
    transaction: vi.fn(),
  };

  const transactionRepository = {
    delete: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
  };

  let service: ResponsesService;

  beforeEach(() => {
    vi.clearAllMocks();

    assessmentRepository.findOne.mockResolvedValue({
      id: 'assessment-1',
      facilityId: 'facility-1',
      templateId: 'template-1',
      status: 'DRAFT',
    });

    facilityAssessmentsService.assertMentorFacilityAccess.mockResolvedValue(
      undefined,
    );

    sectionRepository.findOne.mockResolvedValue({
      id: 'section-1',
      templateId: 'template-1',
      isActive: true,
    });

    questionRepository.find.mockResolvedValue([
      { id: 'question-1' },
      { id: 'question-2' },
    ]);

    transactionRepository.delete.mockResolvedValue({ affected: 0 });
    transactionRepository.findOne.mockResolvedValue(null);
    transactionRepository.create.mockImplementation((value) => value);
    transactionRepository.save.mockImplementation(async (value) => value);

    dataSource.transaction.mockImplementation(
      async (callback: (manager: unknown) => Promise<unknown>) =>
        callback({
          getRepository: () => transactionRepository,
        }),
    );

    scoringService.calculateSectionScore.mockResolvedValue({
      score: 0,
    });

    findingsService.generateAutomaticFindings.mockResolvedValue([]);

    service = new ResponsesService(
      dataSource as unknown as DataSource,
      scoringService as unknown as ScoringService,
      findingsService as unknown as FindingsService,
      facilityAssessmentsService as unknown as FacilityAssessmentsService,
      responseRepository as unknown as Repository<AssessmentResponse>,
      assessmentRepository as unknown as Repository<FacilityAssessment>,
      sectionRepository as unknown as Repository<AssessmentSection>,
      questionRepository as unknown as Repository<AssessmentQuestion>,
    );
  });

  it('clears all saved answers when an explicitly empty array is submitted', async () => {
    const result = await service.saveSectionResponses(
      'assessment-1',
      {
        sectionId: 'section-1',
        responses: [],
      } as SaveSectionResponsesDto,
      'user-1',
      'assignment-1',
    );

    expect(transactionRepository.delete).toHaveBeenCalledTimes(1);

    const deleteCriteria = transactionRepository.delete.mock.calls[0][0];

    expect(deleteCriteria.facilityAssessmentId).toBe('assessment-1');
    expect(
      (deleteCriteria.questionId as { _value: string[] })._value,
    ).toEqual(['question-1', 'question-2']);

    expect(transactionRepository.save).not.toHaveBeenCalled();
    expect(result.responses).toEqual([]);

    expect(scoringService.calculateSectionScore).toHaveBeenCalledWith(
      'assessment-1',
      'section-1',
    );

    expect(findingsService.generateAutomaticFindings).toHaveBeenCalledWith(
      'assessment-1',
      'section-1',
    );
  });

  it('deletes only omitted answers and preserves submitted answers', async () => {
    const existingResponse = {
      id: 'response-1',
      facilityAssessmentId: 'assessment-1',
      questionId: 'question-1',
      answer: 'NO',
    };

    transactionRepository.findOne.mockResolvedValue(existingResponse);

    const result = await service.saveSectionResponses(
      'assessment-1',
      {
        sectionId: 'section-1',
        responses: [
          {
            questionId: 'question-1',
            answer: 'YES',
          },
        ],
      } as SaveSectionResponsesDto,
      'user-1',
      'assignment-1',
    );

    expect(transactionRepository.delete).toHaveBeenCalledTimes(1);

    const deleteCriteria = transactionRepository.delete.mock.calls[0][0];

    expect(deleteCriteria.facilityAssessmentId).toBe('assessment-1');
    expect(
      (deleteCriteria.questionId as { _value: string[] })._value,
    ).toEqual(['question-2']);

    expect(existingResponse.answer).toBe('YES');
    expect(transactionRepository.save).toHaveBeenCalledWith(existingResponse);
    expect(result.responses).toHaveLength(1);
  });

  it('rejects a question belonging to another section before starting a transaction', async () => {
    await expect(
      service.saveSectionResponses(
        'assessment-1',
        {
          sectionId: 'section-1',
          responses: [
            {
              questionId: 'question-from-another-section',
              answer: 'YES',
            },
          ],
        } as SaveSectionResponsesDto,
        'user-1',
        'assignment-1',
      ),
    ).rejects.toThrow(BadRequestException);

    expect(dataSource.transaction).not.toHaveBeenCalled();
    expect(transactionRepository.delete).not.toHaveBeenCalled();
    expect(transactionRepository.save).not.toHaveBeenCalled();
  });

  it('rejects a missing responses array without deleting existing answers', async () => {
    await expect(
      service.saveSectionResponses(
        'assessment-1',
        {
          sectionId: 'section-1',
        } as SaveSectionResponsesDto,
        'user-1',
        'assignment-1',
      ),
    ).rejects.toThrow('Responses must be provided as an array.');

    expect(dataSource.transaction).not.toHaveBeenCalled();
    expect(transactionRepository.delete).not.toHaveBeenCalled();
  });

  it('does not save or delete answers when facility access is denied', async () => {
    facilityAssessmentsService.assertMentorFacilityAccess.mockRejectedValue(
      new Error('Facility access denied'),
    );

    await expect(
      service.saveSectionResponses(
        'assessment-1',
        {
          sectionId: 'section-1',
          responses: [],
        } as SaveSectionResponsesDto,
        'user-1',
        'assignment-1',
      ),
    ).rejects.toThrow('Facility access denied');

    expect(dataSource.transaction).not.toHaveBeenCalled();
  });
});
