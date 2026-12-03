import { BadRequestException, Injectable } from '@nestjs/common';
import { Brackets, DataSource, SelectQueryBuilder } from 'typeorm';

import { Case } from '../../cases/entities/case.entity.js';
import { ReportsQueryDto } from '../dto/reports-query.dto.js';
import { ReportScopeService } from './report-scope.service.js';

@Injectable()
export class ReportQueryService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly reportScopeService: ReportScopeService,
  ) {}

  private applyFilters(
    queryBuilder: SelectQueryBuilder<Case>,
    query: ReportsQueryDto,
  ): void {
    if (query.fromDate) {
      queryBuilder.andWhere('case.notificationDate >= :fromDate', {
        fromDate: query.fromDate,
      });
    }

    if (query.toDate) {
      queryBuilder.andWhere('case.notificationDate <= :toDate', {
        toDate: query.toDate,
      });
    }

    if (query.caseType) {
      queryBuilder.andWhere('case.caseType = :caseType', {
        caseType: query.caseType,
      });
    }

    if (query.status) {
      queryBuilder.andWhere('case.status = :status', {
        status: query.status,
      });
    }

    const hasLocationFilter = Boolean(
      query.countyId ||
      query.subCountyId ||
      query.facilityId ||
      query.communityUnitId,
    );

    if (!hasLocationFilter) return;

    queryBuilder
      .leftJoin('case.facility', 'reportFilterFacility')
      .leftJoin(
        'reportFilterFacility.subCounty',
        'reportFilterFacilitySubCounty',
      )
      .leftJoin(
        'case.responsibleFacility',
        'reportFilterResponsibleFacility',
      )
      .leftJoin(
        'reportFilterResponsibleFacility.subCounty',
        'reportFilterResponsibleFacilitySubCounty',
      )
      .leftJoin('case.communityUnit', 'reportFilterCommunityUnit')
      .leftJoin(
        'reportFilterCommunityUnit.facility',
        'reportFilterCommunityFacility',
      )
      .leftJoin(
        'reportFilterCommunityFacility.subCounty',
        'reportFilterCommunityFacilitySubCounty',
      );

    const paths = [
      {
        facility: 'reportFilterFacility',
        subCounty: 'reportFilterFacilitySubCounty',
      },
      {
        facility: 'reportFilterResponsibleFacility',
        subCounty: 'reportFilterResponsibleFacilitySubCounty',
      },
      {
        facility: 'reportFilterCommunityFacility',
        subCounty: 'reportFilterCommunityFacilitySubCounty',
      },
    ];

    queryBuilder.andWhere(
      new Brackets((location) => {
        paths.forEach((path, index) => {
          const pathCondition = new Brackets((conditions) => {
            if (query.countyId) {
              conditions.andWhere(
                `${path.subCounty}.countyId = :filterCountyId`,
                { filterCountyId: query.countyId },
              );
            }

            if (query.subCountyId) {
              conditions.andWhere(
                `${path.subCounty}.id = :filterSubCountyId`,
                { filterSubCountyId: query.subCountyId },
              );
            }

            if (query.facilityId) {
              conditions.andWhere(
                `${path.facility}.id = :filterFacilityId`,
                { filterFacilityId: query.facilityId },
              );
            }

            if (query.communityUnitId) {
              if (index === 2) {
                conditions.andWhere(
                  'reportFilterCommunityUnit.id = :filterCommunityUnitId',
                  { filterCommunityUnitId: query.communityUnitId },
                );
              } else {
                conditions.andWhere('1 = 0');
              }
            }
          });

          if (index === 0) {
            location.where(pathCondition);
          } else {
            location.orWhere(pathCondition);
          }
        });
      }),
    );
  }

  async buildScopedQuery(
    userId: string,
    assignmentId: string,
    query: ReportsQueryDto,
  ): Promise<SelectQueryBuilder<Case>> {
    if (query.fromDate && query.toDate && query.fromDate > query.toDate) {
      throw new BadRequestException(
        'fromDate cannot be later than toDate.',
      );
    }

    const assignment =
      await this.reportScopeService.getActiveAssignment(
        userId,
        assignmentId,
      );

    const queryBuilder = this.dataSource
      .getRepository(Case)
      .createQueryBuilder('case');

    await this.reportScopeService.applyAssignmentScope(
      queryBuilder,
      assignment,
    );

    this.applyFilters(queryBuilder, query);

    return queryBuilder;
  }
}
