
import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import {
  ObjectLiteral,
  SelectQueryBuilder,
} from 'typeorm';

export interface ReportDateFilter {
  startDate?: string | Date;
  endDate?: string | Date;
}

export interface ReportCount {
  label: string;
  count: number;
}

export interface ReportTrend {
  date: string;
  count: number;
}

export interface ReportPagination {
  page: number;
  limit: number;
}

export interface ReportPaginationMetadata {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
}

export interface ReportMetadata {
  generatedAt: string;
  filters: {
    startDate: string | null;
    endDate: string | null;
  };
  pagination?: ReportPaginationMetadata;
}

export interface PaginatedReport<T> {
  data: T[];
  metadata: ReportMetadata;
}

@Injectable()
export class ReportsService {
  private normalizeDate(
    value: string | Date,
    fieldName: string,
  ): Date {
    const date = value instanceof Date
      ? new Date(value)
      : new Date(value);

    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException(
        `${fieldName} must be a valid date`,
      );
    }

    return date;
  }

  validateDateRange(filter: ReportDateFilter): {
    startDate?: Date;
    endDate?: Date;
  } {
    const startDate = filter.startDate
      ? this.normalizeDate(filter.startDate, 'startDate')
      : undefined;

    const endDate = filter.endDate
      ? this.normalizeDate(filter.endDate, 'endDate')
      : undefined;

    if (
      startDate &&
      endDate &&
      startDate.getTime() > endDate.getTime()
    ) {
      throw new BadRequestException(
        'startDate cannot be later than endDate',
      );
    }

    return { startDate, endDate };
  }

  applyDateFilter<T extends ObjectLiteral>(
    query: SelectQueryBuilder<T>,
    alias: string,
    column: string,
    filter: ReportDateFilter,
  ): SelectQueryBuilder<T> {
    const { startDate, endDate } =
      this.validateDateRange(filter);

    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(alias)) {
      throw new BadRequestException('Invalid query alias');
    }

    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(column)) {
      throw new BadRequestException('Invalid date column');
    }

    const qualifiedColumn = `${alias}.${column}`;

    if (startDate) {
      query.andWhere(
        `${qualifiedColumn} >= :reportStartDate`,
        { reportStartDate: startDate },
      );
    }

    if (endDate) {
      const inclusiveEndDate = new Date(endDate);
      inclusiveEndDate.setHours(23, 59, 59, 999);

      query.andWhere(
        `${qualifiedColumn} <= :reportEndDate`,
        { reportEndDate: inclusiveEndDate },
      );
    }

    return query;
  }

  /**
   * Normalize and validate pagination parameters.
   */
  normalizePagination(
    pagination: Partial<ReportPagination>,
  ): ReportPagination {
    const page = Number(pagination.page ?? 1);
    const limit = Number(pagination.limit ?? 20);

    if (
      !Number.isInteger(page) ||
      page < 1
    ) {
      throw new BadRequestException(
        'page must be a positive integer',
      );
    }

    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new BadRequestException(
        'limit must be an integer between 1 and 100',
      );
    }

    return { page, limit };
  }

  /**
   * Apply pagination to a TypeORM query builder and return
   * the selected rows with their pagination metadata.
   */
  async paginateQuery<T extends ObjectLiteral>(
    query: SelectQueryBuilder<T>,
    pagination: Partial<ReportPagination>,
    filter: ReportDateFilter = {},
  ): Promise<PaginatedReport<T>> {
    const { page, limit } =
      this.normalizePagination(pagination);

    const [data, total] = await query
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data,
      metadata: this.buildReportMetadata(
        filter,
        this.buildPaginationMetadata(page, limit, total),
      ),
    };
  }

  /**
   * Paginate an array that has already been loaded.
   * Prefer paginateQuery for database-backed reports.
   */
  paginateArray<T>(
    items: T[],
    pagination: Partial<ReportPagination>,
    filter: ReportDateFilter = {},
  ): PaginatedReport<T> {
    const { page, limit } =
      this.normalizePagination(pagination);

    const total = items.length;
    const startIndex = (page - 1) * limit;

    return {
      data: items.slice(startIndex, startIndex + limit),
      metadata: this.buildReportMetadata(
        filter,
        this.buildPaginationMetadata(page, limit, total),
      ),
    };
  }

  buildPaginationMetadata(
    page: number,
    limit: number,
    total: number,
  ): ReportPaginationMetadata {
    const totalPages = Math.ceil(total / limit);

    return {
      page,
      limit,
      total,
      totalPages,
      hasPreviousPage: page > 1,
      hasNextPage: page < totalPages,
    };
  }

  /**
   * Build consistent metadata for report responses.
   */
  buildReportMetadata(
    filter: ReportDateFilter = {},
    pagination?: ReportPaginationMetadata,
  ): ReportMetadata {
    const { startDate, endDate } =
      this.validateDateRange(filter);

    return {
      generatedAt: new Date().toISOString(),
      filters: {
        startDate: startDate
          ? this.formatDate(startDate)
          : null,
        endDate: endDate
          ? this.formatDate(endDate)
          : null,
      },
      ...(pagination ? { pagination } : {}),
    };
  }

  calculatePercentage(
    numerator: number,
    denominator: number,
    decimalPlaces = 1,
  ): number {
    if (
      !Number.isFinite(numerator) ||
      !Number.isFinite(denominator) ||
      denominator <= 0
    ) {
      return 0;
    }

    const factor = 10 ** decimalPlaces;

    return Math.round(
      (numerator / denominator) * 100 * factor,
    ) / factor;
  }

  normalizeCounts(
    rows: Array<{
      label: string | null;
      count: string | number;
    }>,
  ): ReportCount[] {
    return rows.map((row) => ({
      label: row.label ?? 'Unspecified',
      count: Number(row.count) || 0,
    }));
  }

  calculateTotal(counts: ReportCount[]): number {
    return counts.reduce(
      (total, item) => total + item.count,
      0,
    );
  }

  buildDailyTrend(
    rows: Array<{
      date: string | Date;
      count: string | number;
    }>,
    filter: ReportDateFilter,
  ): ReportTrend[] {
    const { startDate, endDate } =
      this.validateDateRange(filter);

    if (!startDate || !endDate) {
      throw new BadRequestException(
        'Both startDate and endDate are required to build a daily trend',
      );
    }

    const counts = new Map<string, number>();

    for (const row of rows) {
      const date = new Date(row.date);

      if (Number.isNaN(date.getTime())) {
        continue;
      }

      const key = this.formatDate(date);

      counts.set(
        key,
        (counts.get(key) ?? 0) + (Number(row.count) || 0),
      );
    }

    const result: ReportTrend[] = [];
    const current = new Date(startDate);
    const lastDate = new Date(endDate);

    current.setHours(0, 0, 0, 0);
    lastDate.setHours(0, 0, 0, 0);

    while (current <= lastDate) {
      const date = this.formatDate(current);

      result.push({
        date,
        count: counts.get(date) ?? 0,
      });

      current.setDate(current.getDate() + 1);
    }

    return result;
  }

  formatDate(value: string | Date): string {
    const date = value instanceof Date
      ? value
      : new Date(value);

    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException(
        'Cannot format an invalid date',
      );
    }

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }
}
