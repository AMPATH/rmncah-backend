import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';

import { CaseRecommendationAssignment } from '../../recommendation-assignments/entities/case-recommendation-assignment.entity.js';
import { User } from '../../../shared/users/entities/user.entity.js';

@Entity('recommendationActivities')
@Index('IDX_recommendationActivities_assignmentId', ['assignmentId'])
@Index('IDX_recommendationActivities_createdBy', ['createdBy'])
export class RecommendationActivity {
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

  @Column({ type: 'date' })
  activityDate: string;

  @Column({ type: 'text' })
  description: string;

  // Optional progress snapshot recorded with this activity.
  @Column({ type: 'tinyint', unsigned: true, nullable: true })
  progressPercentage: number | null;

  @Column({ type: 'varchar', length: 36 })
  createdBy: string;

  @ManyToOne(() => User, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'createdBy' })
  actor: Relation<User>;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;
}
