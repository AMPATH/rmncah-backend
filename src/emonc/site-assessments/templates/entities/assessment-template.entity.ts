
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Index,
} from 'typeorm';

import type { Relation } from 'typeorm';
import { AssessmentSection } from './assessment-section.entity.js';


@Entity('assessmentTemplates')
@Index(['code', 'version'], { unique: true })
export class AssessmentTemplate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'varchar',
    length: 100,
  })
  code: string;

  @Column({
    type: 'varchar',
    length: 200,
  })
  name: string;

  @Column({
    type: 'varchar',
    length: 20,
  })
  version: string;

  @Column({
    type: 'text',
    nullable: true,
  })
  description: string | null;

  @Column({
    type: 'boolean',
    default: true,
  })
  isActive: boolean;

  // Relationships

  @OneToMany(
    () => AssessmentSection,
    (section) => section.template,
  )
  sections: Relation<AssessmentSection[]>;

  // Timestamps

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
