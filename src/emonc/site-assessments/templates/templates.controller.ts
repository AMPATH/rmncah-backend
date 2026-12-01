
import { Controller, Get } from '@nestjs/common';

import { TemplatesService } from './templates.service.js';

@Controller('emonc/site-assessments/templates')
export class TemplatesController {
  constructor(
    private readonly templatesService: TemplatesService,
  ) {}

  @Get('active')
  getActiveTemplate() {
    return this.templatesService.getActiveTemplate();
  }
}
