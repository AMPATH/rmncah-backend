
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AssessmentTemplate } from './entities/assessment-template.entity.js';

@Injectable()
export class TemplatesService {
  constructor(
    @InjectRepository(AssessmentTemplate)
    private readonly templateRepository: Repository<AssessmentTemplate>,
  ) {}

  async getActiveTemplate(): Promise<AssessmentTemplate> {
    const template = await this.templateRepository.findOne({
      where: {
        code: 'EMONC_MENTORSHIP_ASSESSMENT',
        isActive: true,
      },
      relations: {
        sections: {
          questions: true,
        },
      },
      order: {
        sections: {
          order: 'ASC',
          questions: {
            order: 'ASC',
          },
        },
      },
    });

    if (!template) {
      throw new NotFoundException(
        'The active EmONC mentorship assessment template was not found.',
      );
    }

    return template;
  }
}
