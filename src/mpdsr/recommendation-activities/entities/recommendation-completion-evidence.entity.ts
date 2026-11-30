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

import { User } from '../../../shared/users/entities/user.entity.js';
import { RecommendationCompletionSubmission } from './recommendation-completion-submission.entity.js';

@Entity('recommendationCompletionEvidence')
@Index('IDX_recommendationCompletionEvidence_submissionId', ['submissionId'])
@Index('IDX_recommendationCompletionEvidence_uploadedBy', ['uploadedBy'])
@Index('UQ_recommendationCompletionEvidence_objectKey', ['objectKey'], {
  unique: true,
})
export class RecommendationCompletionEvidence {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  submissionId: string;

  @ManyToOne(
    () => RecommendationCompletionSubmission,
    (submission) => submission.evidence,
    { nullable: false, onDelete: 'RESTRICT' },
  )
  @JoinColumn({ name: 'submissionId' })
  submission: Relation<RecommendationCompletionSubmission>;

  @Column({ type: 'varchar', length: 255 })
  originalFilename: string;

  @Column({ type: 'varchar', length: 127 })
  contentType: string;

  @Column({ type: 'int', unsigned: true })
  sizeBytes: number;

  @Column({ type: 'varchar', length: 512 })
  objectKey: string;

  @Column({ type: 'varchar', length: 36 })
  uploadedBy: string;

  @ManyToOne(() => User, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'uploadedBy' })
  uploader: Relation<User>;

  @CreateDateColumn({ type: 'datetime' })
  uploadedAt: Date;
}
