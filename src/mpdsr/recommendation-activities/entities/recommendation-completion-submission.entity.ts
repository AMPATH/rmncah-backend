import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';

import { CaseRecommendationAssignment } from '../../recommendation-assignments/entities/case-recommendation-assignment.entity.js';
import { User } from '../../../shared/users/entities/user.entity.js';
import { RecommendationCompletionStatus } from '../enums/recommendation-completion-status.enum.js';
import { RecommendationCompletionEvidence } from './recommendation-completion-evidence.entity.js';

@Entity('recommendationCompletionSubmissions')
@Index('IDX_recommendationCompletionSubmissions_assignmentId', ['assignmentId'])
@Index('IDX_recommendationCompletionSubmissions_status', ['status'])
@Index('IDX_recommendationCompletionSubmissions_submittedBy', ['submittedBy'])
@Index('IDX_recommendationCompletionSubmissions_reviewedBy', ['reviewedBy'])
export class RecommendationCompletionSubmission {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  assignmentId: string;

  @ManyToOne(() => CaseRecommendationAssignment, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'assignmentId' })
  assignment: Relation<CaseRecommendationAssignment>;

  @Column({ type: 'text' })
  completionSummary: string;

  @Column({
    type: 'enum',
    enum: RecommendationCompletionStatus,
    default: RecommendationCompletionStatus.PENDING,
  })
  status: RecommendationCompletionStatus;

  @Column({ type: 'varchar', length: 36 })
  submittedBy: string;

  @ManyToOne(() => User, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'submittedBy' })
  submitter: Relation<User>;

  @CreateDateColumn({ type: 'datetime' })
  submittedAt: Date;

  @Column({ type: 'varchar', length: 36, nullable: true })
  reviewedBy: string | null;

  @ManyToOne(() => User, {
    nullable: true,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'reviewedBy' })
  reviewer: Relation<User> | null;

  @Column({ type: 'datetime', nullable: true })
  reviewedAt: Date | null;

  @Column({ type: 'text', nullable: true })
  reviewRemarks: string | null;

  @OneToMany(() => RecommendationCompletionEvidence, (evidence) => evidence.submission)
  evidence: Relation<RecommendationCompletionEvidence[]>;
}
