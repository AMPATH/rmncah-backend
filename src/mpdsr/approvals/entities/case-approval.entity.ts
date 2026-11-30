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

import { Case } from '../../cases/entities/case.entity.js';
import { User } from '../../../shared/users/entities/user.entity.js';
import { CaseApprovalDecision } from '../enums/case-approval.enum.js';

@Entity('caseApprovals')
@Index('IDX_caseApprovals_caseId', ['caseId'])
@Index('IDX_caseApprovals_decidedBy', ['decidedBy'])
export class CaseApproval {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  caseId: string;

  @ManyToOne(() => Case, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'caseId' })
  case: Relation<Case>;

  @Column({ type: 'enum', enum: CaseApprovalDecision })
  decision: CaseApprovalDecision;

  @Column({ type: 'varchar', length: 36 })
  decidedBy: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'decidedBy' })
  decider: Relation<User>;

  @Column({ type: 'text', nullable: true })
  remarks: string | null;

  @CreateDateColumn({ type: 'datetime' })
  decidedAt: Date;
}
