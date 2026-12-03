import { Injectable } from '@nestjs/common';

import { CaseType } from '../../cases/enums/case.enum.js';
import { ReportsQueryDto } from '../dto/reports-query.dto.js';
import { ReportQueryService } from './report-query.service.js';

@Injectable()
export class CausesOfDeathReportsService {
  constructor(private readonly reportQueryService: ReportQueryService) {}

  async getCausesOfDeath(
    query: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    const base = await this.reportQueryService.buildScopedQuery(
      userId,
      assignmentId,
      query,
    );

    const maternalRows = await base
      .clone()
      .innerJoin('case.maternalDetails', 'maternalDetail')
      .innerJoin('maternalDetail.finalCause', 'finalCause')
      .andWhere('case.caseType = :maternalCaseType', {
        maternalCaseType: CaseType.MATERNAL,
      })
      .select('finalCause.id', 'causeId')
      .addSelect('finalCause.code', 'code')
      .addSelect('finalCause.description', 'description')
      .addSelect('COUNT(DISTINCT case.id)', 'count')
      .groupBy('finalCause.id')
      .addGroupBy('finalCause.code')
      .addGroupBy('finalCause.description')
      .orderBy('COUNT(DISTINCT case.id)', 'DESC')
      .addOrderBy('finalCause.code', 'ASC')
      .getRawMany<{
        causeId: string;
        code: string;
        description: string;
        count: string;
      }>();

    const perinatalRows = await base
      .clone()
      .innerJoin('case.perinatalDetails', 'perinatalDetail')
      .innerJoin('perinatalDetail.finalCause', 'finalCause')
      .andWhere('case.caseType = :perinatalCaseType', {
        perinatalCaseType: CaseType.PERINATAL,
      })
      .select('finalCause.id', 'causeId')
      .addSelect('finalCause.code', 'code')
      .addSelect('finalCause.description', 'description')
      .addSelect('COUNT(DISTINCT case.id)', 'count')
      .groupBy('finalCause.id')
      .addGroupBy('finalCause.code')
      .addGroupBy('finalCause.description')
      .orderBy('COUNT(DISTINCT case.id)', 'DESC')
      .addOrderBy('finalCause.code', 'ASC')
      .getRawMany<{
        causeId: string;
        code: string;
        description: string;
        count: string;
      }>();

    const maternal = maternalRows.map((row) => ({
      causeId: row.causeId,
      code: row.code,
      description: row.description,
      count: Number(row.count),
    }));

    const perinatal = perinatalRows.map((row) => ({
      causeId: row.causeId,
      code: row.code,
      description: row.description,
      count: Number(row.count),
    }));

    return {
      filters: query,
      maternal,
      perinatal,
      totalMaternalWithFinalCause: maternal.reduce(
        (total, row) => total + row.count,
        0,
      ),
      totalPerinatalWithFinalCause: perinatal.reduce(
        (total, row) => total + row.count,
        0,
      ),
    };
  }
}
