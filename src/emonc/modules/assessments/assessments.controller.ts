import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Patch,
  Delete,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { AssessmentsService } from './assessments.service.js';

import { CreateModuleAssessmentDto } from './dto/create-module-assessment.dto.js';
import { UpdateModuleAssessmentDto } from './dto/update-module-assessment.dto.js';
import { CreateAssessmentQuestionDto } from './dto/create-assessment-question.dto.js';
import { UpdateAssessmentQuestionDto } from './dto/update-assessment-question.dto.js';
import { SubmitAssessmentDto } from './dto/submit-assessment-question.dto.js';
import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../shared/rbac/roles/guards/roles.guard.js';
import { Roles } from '../../../shared/rbac/roles/decorators/roles.decorator.js';
import { SystemModule } from '../../../shared/rbac/enum/system-module.enum.js';
import { EmoncRole } from '../../../shared/enums/emonc-role.enum.js';



@Controller('emonc/assessments')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AssessmentsController {
  constructor(
    private readonly assessmentsService: AssessmentsService,
  ) {}

  // --------------------------------------------------
  // PROGRAM LEAD: ASSESSMENT MANAGEMENT
  // --------------------------------------------------

  @Post()
  @Roles(SystemModule.EMONC, EmoncRole.PROGRAM_LEAD)
  createAssessment(@Body() dto: CreateModuleAssessmentDto) {
    return this.assessmentsService.createAssessment(dto);
  }

  @Get()
  @Roles(SystemModule.EMONC, EmoncRole.PROGRAM_LEAD)
  findAllAssessments(
    @Query('trainingModuleId') trainingModuleId?: string,
  ) {
    return this.assessmentsService.findAllAssessments(
      trainingModuleId,
    );
  }

  @Get(':id')
  @Roles(SystemModule.EMONC, EmoncRole.PROGRAM_LEAD)
  findAssessment(@Param('id') id: string) {
    return this.assessmentsService.findAssessmentById(id);
  }

  @Patch(':id')
  @Roles(SystemModule.EMONC, EmoncRole.PROGRAM_LEAD)
  updateAssessment(
    @Param('id') id: string,
    @Body() dto: UpdateModuleAssessmentDto,
  ) {
    return this.assessmentsService.updateAssessment(id, dto);
  }

  @Patch(':id/publish')
  @Roles(SystemModule.EMONC, EmoncRole.PROGRAM_LEAD)
  publishAssessment(@Param('id') id: string) {
    return this.assessmentsService.publishAssessment(id);
  }

  @Patch(':id/unpublish')
  @Roles(SystemModule.EMONC, EmoncRole.PROGRAM_LEAD)
  unpublishAssessment(@Param('id') id: string) {
    return this.assessmentsService.unpublishAssessment(id);
  }

  // --------------------------------------------------
  // PROGRAM LEAD: QUESTION MANAGEMENT
  // --------------------------------------------------

  @Post('questions')
  @Roles(SystemModule.EMONC, EmoncRole.PROGRAM_LEAD)
  addQuestion(@Body() dto: CreateAssessmentQuestionDto) {
    return this.assessmentsService.addQuestion(dto);
  }

  @Get(':id/questions')
  @Roles(SystemModule.EMONC, EmoncRole.PROGRAM_LEAD)
  findAssessmentQuestions(@Param('id') id: string) {
    return this.assessmentsService.findAssessmentQuestions(id);
  }

  @Patch('questions/:questionId')
  @Roles(SystemModule.EMONC, EmoncRole.PROGRAM_LEAD)
  updateQuestion(
    @Param('questionId') questionId: string,
    @Body() dto: UpdateAssessmentQuestionDto,
  ) {
    return this.assessmentsService.updateQuestion(
      questionId,
      dto,
    );
  }

  @Delete('questions/:questionId')
  @Roles(SystemModule.EMONC, EmoncRole.PROGRAM_LEAD)
  removeQuestion(@Param('questionId') questionId: string) {
    return this.assessmentsService.removeQuestion(questionId);
  }

  // --------------------------------------------------
  // MENTEE: TAKE ASSESSMENTS
  // --------------------------------------------------

  @Post(':id/attempts')
  @Roles(SystemModule.EMONC, EmoncRole.MENTEE)
  startAttempt(
    @Param('id') assessmentId: string,
    @Query('assignmentId') assignmentId: string,
    @Req() req: any,
  ) {
    return this.assessmentsService.startAttempt(
      assessmentId,
      req.user.id,
      assignmentId,
    );
  }

  @Post('attempts/:attemptId/submit')
  @Roles(SystemModule.EMONC, EmoncRole.MENTEE)
  submitAttempt(
    @Param('attemptId') attemptId: string,
    @Body() dto: SubmitAssessmentDto,
    @Req() req: any,
  ) {
    return this.assessmentsService.submitAttempt(
      attemptId,
      req.user.id,
      dto,
    );
  }

  @Get(':id/my-attempts')
  @Roles(SystemModule.EMONC, EmoncRole.MENTEE)
  findMyAttempts(
    @Param('id') assessmentId: string,
    @Req() req: any,
  ) {
    return this.assessmentsService.findMyAttempts(
      assessmentId,
      req.user.id,
    );
  }
}