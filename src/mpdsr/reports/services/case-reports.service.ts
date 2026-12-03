import { Injectable } from '@nestjs/common';

import { ReportsQueryDto } from '../dto/reports-query.dto.js';
import { ReportQueryService } from './report-query.service.js';

@Injectable()
export class CaseReportsService {
  constructor(private readonly reportQueryService: ReportQueryService) {}

  async getCaseRegister(
    query: ReportsQueryDto,
    userId: string,
    assignmentId: string,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;

    const queryBuilder =
      await this.reportQueryService.buildScopedQuery(
        userId,
        assignmentId,
        query,
      );

    queryBuilder
      .select([
        'case.id',
        'case.caseNumber',
        'case.caseType',
        'case.status',
        'case.reportingSetting',
        'case.notificationDate',
        'case.createdAt',
        'case.facilityId',
        'case.responsibleFacilityId',
        'case.communityUnitId',
      ])
      .leftJoin('case.facility', 'facility')
      .addSelect(['facility.id', 'facility.name', 'facility.mflCode'])
      .leftJoin('case.responsibleFacility', 'responsibleFacility')
      .addSelect([
        'responsibleFacility.id',
        'responsibleFacility.name',
        'responsibleFacility.mflCode',
      ])
      .leftJoin('case.communityUnit', 'communityUnit')
      .addSelect(['communityUnit.id', 'communityUnit.name'])
      .leftJoin('case.maternalDetails', 'maternalDetails')
      .addSelect([
        'maternalDetails.id',
        'maternalDetails.finalCauseId',
      ])
      .leftJoin('maternalDetails.finalCause', 'maternalFinalCause')
      .addSelect([
        'maternalFinalCause.id',
        'maternalFinalCause.code',
        'maternalFinalCause.description',
      ])
      .leftJoin('case.perinatalDetails', 'perinatalDetails')
      .addSelect([
        'perinatalDetails.id',
        'perinatalDetails.birthOutcome',
        'perinatalDetails.finalCauseId',
      ])
      .leftJoin('perinatalDetails.finalCause', 'perinatalFinalCause')
      .addSelect([
        'perinatalFinalCause.id',
        'perinatalFinalCause.code',
        'perinatalFinalCause.description',
      ])
      .orderBy('case.notificationDate', 'DESC')
      .addOrderBy('case.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [data, total] = await queryBuilder.getManyAndCount();

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      filters: query,
    };
  }
}
