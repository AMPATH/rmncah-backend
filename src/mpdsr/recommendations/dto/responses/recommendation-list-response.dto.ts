import {
  RecommendationAssignmentStatus,
  RecommendationAssignmentLevel,
} from '../../../recommendation-assignments/enums/recommendation-assignment.enum.js';
import {
  RecommendationCompletionFilter,
} from '../list-recommendations-query.dto.js';
import {
  RecommendationEscalationStatus,
  RecommendationEscalationType,
} from '../../../recommendation-escalations/enums/recommendation-escalation.enum.js';

export class RecommendationPersonDto {
  id: string;
  name: string;
}

export class RecommendationCurrentAssignmentDto {
  id: string;
  status: RecommendationAssignmentStatus;
  targetLevel: RecommendationAssignmentLevel;
  responsibleUser: RecommendationPersonDto | null;
  dueDate: string;
  isOverdue: boolean;
}

export class RecommendationPreviousAssignmentDto {
  id: string;
  targetLevel: RecommendationAssignmentLevel;
  status: RecommendationAssignmentStatus;
  responsibleUser: RecommendationPersonDto | null;
}

export class RecommendationEscalationInfoDto {
  isEscalated: boolean;
  status: RecommendationEscalationStatus | null;
  type: RecommendationEscalationType | null;
  escalatedFrom: RecommendationPersonDto | null;
  escalatedTo: RecommendationPersonDto | null;
  reason: string | null;
  escalatedAt: Date | null;
  resolvedAt: Date | null;
  resolvedBy: RecommendationPersonDto | null;
  resolutionReason: string | null;
}

export class RecommendationListItemDto {
  recommendationId: string;
  recommendation: string;
  caseNumber: string;
  caseType: string;
  contributingFactor: string | null;
  currentAssignment: RecommendationCurrentAssignmentDto;
  completionStatus: RecommendationCompletionFilter;
  previousAssignment: RecommendationPreviousAssignmentDto | null;
  escalation: RecommendationEscalationInfoDto;
  createdAt: Date;
}

export class RecommendationListResponseDto {
  items: RecommendationListItemDto[];
  total: number;
  page: number;
  limit: number;
}

export class RecommendationHistoryItemDto {
  assignmentId: string;
  status: RecommendationAssignmentStatus;
  targetLevel: RecommendationAssignmentLevel;
  responsibleUser: RecommendationPersonDto | null;
  assignedBy: RecommendationPersonDto | null;
  dueDate: string;
  declineReason: string | null;
  reassignmentReason: string | null;
  createdAt: Date;
  escalation: RecommendationEscalationInfoDto | null;
}
