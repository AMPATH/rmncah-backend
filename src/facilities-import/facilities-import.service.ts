import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import ExcelJS from 'exceljs';
import { createHash } from 'node:crypto';

import { County } from '../locations/counties/entities/county.entity.js';
import { SubCounty } from '../locations/sub-counties/entities/sub-county.entity.js';
import { Facility } from '../facilities/entities/facility.entity.js';
import { CommunityUnit } from '../locations/community-units/entities/community-unit.entity.js';
import {
  FacilityLevel,
  FacilityOwnership,
  FacilityType,
} from '../facilities/enums/facility.enum.js';
import { AuditService } from '../shared/audit/audit.service.js';
import { AuditAction } from '../shared/audit/enums/audit-action.enum.js';
import { AuditModule } from '../shared/audit/enums/audit-module.enum.js';

type Issue = {
  sheet: string;
  row: number;
  field: string;
  message: string;
};

type FacilityRow = {
  row: number;
  countyCode: string;
  subCountyCode: string;
  name: string;
  mflCode: string;
  level: FacilityLevel;
  type: FacilityType | null;
  ownership: FacilityOwnership | null;
  isActive: boolean;
  status?: 'CREATE' | 'SKIP' | 'CONFLICT';
};

type CommunityUnitRow = {
  row: number;
  facilityMflCode: string;
  name: string;
  code: string | null;
  isActive: boolean;
  status?: 'CREATE' | 'SKIP' | 'CONFLICT';
};

type ParsedWorkbook = {
  facilities: FacilityRow[];
  communityUnits: CommunityUnitRow[];
  errors: Issue[];
};

const FACILITY_HEADERS = [
  'County Code',
  'SubCounty Code',
  'Facility Name',
  'MFL Code',
  'Facility Level',
  'Facility Type',
  'Ownership',
  'Active',
];

const COMMUNITY_UNIT_HEADERS = [
  'Facility MFL Code',
  'Community Unit Name',
  'Community Unit Code',
  'Active',
];

const normalize = (value: unknown): string =>
  String(value ?? '').trim().replace(/\s+/g, ' ');

const key = (value: unknown): string => normalize(value).toLowerCase();

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    if ('text' in value) return normalize(value.text);
    if ('result' in value) return normalize(value.result);
    if ('richText' in value) {
      return normalize(value.richText.map((part) => part.text).join(''));
    }
  }
  return normalize(value);
}

function isNumericCellValue(value: ExcelJS.CellValue): boolean {
  if (typeof value === 'number') return true;

  if (
    value !== null &&
    typeof value === 'object' &&
    'result' in value &&
    typeof value.result === 'number'
  ) {
    return true;
  }

  return false;
}

function parseBoolean(value: string, fallback = true): boolean | null {
  if (!value) return fallback;
  if (['true', 'yes', '1', 'active'].includes(value.toLowerCase())) return true;
  if (['false', 'no', '0', 'inactive'].includes(value.toLowerCase())) return false;
  return null;
}

function enumValue<T extends Record<string, string>>(
  values: T,
  value: string,
): T[keyof T] | null {
  const match = Object.values(values).find(
    (candidate) => candidate.toLowerCase() === value.toLowerCase(),
  );
  return (match as T[keyof T]) ?? null;
}

@Injectable()
export class FacilitiesImportService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  async createTemplate(): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'RMNCAH';
    workbook.subject = 'Facility and Community Unit bulk import';
    workbook.created = new Date();

    const facilities = workbook.addWorksheet('Facilities');
    facilities.addRow(FACILITY_HEADERS);
    facilities.getRow(1).font = { bold: true };
    facilities.views = [{ state: 'frozen', ySplit: 1 }];
    facilities.columns = [
      { width: 16, style: { numFmt: '@' } },
      { width: 18, style: { numFmt: '@' } },
      { width: 34 },
      { width: 16, style: { numFmt: '@' } },
      { width: 20 },
      { width: 30 },
      { width: 20 },
      { width: 14 },
    ];
    facilities.addRow([
      '027',
      'UG-SUBCOUNTY-CODE',
      'Example Facility',
      '00000',
      'Level 3',
      'Health Centre',
      'Public',
      'Yes',
    ]);

    const units = workbook.addWorksheet('Community Units');
    units.addRow(COMMUNITY_UNIT_HEADERS);
    units.getRow(1).font = { bold: true };
    units.views = [{ state: 'frozen', ySplit: 1 }];
    units.columns = [
      { width: 20, style: { numFmt: '@' } },
      { width: 34 },
      { width: 22, style: { numFmt: '@' } },
      { width: 14 },
    ];
    units.addRow(['00000', 'Example Community Unit', '', 'Yes']);

    const instructions = workbook.addWorksheet('Instructions');
    instructions.addRows([
      ['RMNCAH LOCATION IMPORT TEMPLATE'],
      ['Delete the example rows before uploading your data.'],
      ['Facilities: County Code and SubCounty Code must match existing location records.'],
      ['Facility Level must be one of: Level 2, Level 3, Level 4, Level 5, Level 6.'],
      ['Facility Type and Ownership are optional. Use the exact values shown below.'],
      ['Facility Types: Dispensary, Medical Clinic, Health Centre, Nursing Home, Sub-County Hospital, County Referral Hospital, National Referral Hospital.'],
      ['Ownership: Public, Private, Faith Based, NGO, Other.'],
      ['Community Units: Facility MFL Code must identify an existing facility or one listed on the Facilities sheet.'],
      ['Active accepts Yes/No, True/False, or 1/0. Blank defaults to Yes.'],
      ['Do not change the column headers or worksheet names.'],
      ['Existing identical records are skipped. Conflicting records are not overwritten.'],
      ['County and SubCounty codes must be entered as text to preserve leading zeroes.'],
    ]);
    instructions.getColumn(1).width = 125;
    instructions.getColumn(1).alignment = { wrapText: true };

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  async preview(file: Express.Multer.File) {
    const parsed = await this.parse(file.buffer);
    const validation = await this.validate(parsed, this.dataSource.manager);

    const fingerprint = createHash('sha256')
      .update(file.buffer)
      .digest('hex');

    const facilityCounts = this.countStatuses(validation.facilities);
    const communityUnitCounts = this.countStatuses(validation.communityUnits);

    return {
      fingerprint,
      summary: {
        facilities: facilityCounts,
        communityUnits: communityUnitCounts,
        errors: validation.errors.length,
      },
      errors: validation.errors,
      facilities: validation.facilities,
      communityUnits: validation.communityUnits,
      canConfirm:
        validation.errors.length === 0 &&
        !validation.facilities.some((row) => row.status === 'CONFLICT') &&
        !validation.communityUnits.some((row) => row.status === 'CONFLICT'),
    };
  }

  async confirm(
    file: Express.Multer.File,
    fingerprint: string,
    actorUserId: string,
  ) {
    if (!fingerprint || !/^[a-f0-9]{64}$/i.test(fingerprint)) {
      throw new BadRequestException('A valid preview fingerprint is required.');
    }

    const actualFingerprint = createHash('sha256')
      .update(file.buffer)
      .digest('hex');

    if (actualFingerprint !== fingerprint.toLowerCase()) {
      throw new BadRequestException(
        'The uploaded workbook differs from the previewed workbook. Preview it again.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const parsed = await this.parse(file.buffer);

      // Lock every existing facility referenced by either worksheet before
      // validation. This uses the same parent-row lock as Community Unit
      // creation/reassignment and Facility activation/deactivation.
      const referencedMflCodes = [
        ...new Set([
          ...parsed.facilities.map((row) => row.mflCode),
          ...parsed.communityUnits.map((row) => row.facilityMflCode),
        ].map(key).filter(Boolean)),
      ].sort();

      if (referencedMflCodes.length > 0) {
        await manager
          .getRepository(Facility)
          .createQueryBuilder('facility')
          .where('LOWER(TRIM(facility.mflCode)) IN (:...mflCodes)', {
            mflCodes: referencedMflCodes,
          })
          .orderBy('facility.id', 'ASC')
          .setLock('pessimistic_write')
          .getMany();
      }

      const validation = await this.validate(parsed, manager);

      const facilityConflicts = validation.facilities.filter(
        (row) => row.status === 'CONFLICT',
      );
      const communityUnitConflicts = validation.communityUnits.filter(
        (row) => row.status === 'CONFLICT',
      );

      if (
        validation.errors.length > 0 ||
        facilityConflicts.length > 0 ||
        communityUnitConflicts.length > 0
      ) {
        throw new BadRequestException({
          message:
            'The workbook contains validation errors or conflicting records. No records were imported.',
          errors: validation.errors,
          conflicts: {
            facilities: facilityConflicts,
            communityUnits: communityUnitConflicts,
          },
        });
      }

      const facilityRepository = manager.getRepository(Facility);
      const communityUnitRepository = manager.getRepository(CommunityUnit);

      const subCountyCodes = [
        ...new Set(
          validation.facilities
            .filter((row) => row.status === 'CREATE')
            .map((row) => row.subCountyCode),
        ),
      ];

      const subCounties = subCountyCodes.length
        ? await manager.getRepository(SubCounty).find({
            where: { code: In(subCountyCodes) },
          })
        : [];

      const subCountyByCode = new Map(
        subCounties.map((subCounty) => [subCounty.code, subCounty]),
      );

      let facilitiesCreated = 0;
      let facilitiesSkipped = 0;

      for (const row of validation.facilities) {
        if (row.status === 'SKIP') {
          facilitiesSkipped++;
          continue;
        }

        if (row.status !== 'CREATE') continue;

        const subCounty = subCountyByCode.get(row.subCountyCode);
        if (!subCounty) {
          throw new BadRequestException(
            `SubCounty ${row.subCountyCode} is no longer available. Preview the workbook again.`,
          );
        }

        try {
          await facilityRepository.save(
            facilityRepository.create({
              subCountyId: subCounty.id,
              name: row.name,
              mflCode: row.mflCode,
              level: row.level,
              type: row.type,
              ownership: row.ownership,
              isActive: row.isActive,
            }),
          );
        } catch (error) {
          if (this.isDuplicateEntryError(error)) {
            throw new ConflictException(
              `Facility MFL code "${row.mflCode}" was created by another request. Preview the workbook again.`,
            );
          }
          throw error;
        }

        facilitiesCreated++;
      }

      // Resolve every parent facility, including facilities that were
      // already in the database and were not listed on the Facilities sheet.
      const allParentMflCodes = [
        ...new Set(
          [
            ...validation.facilities.map((row) => row.mflCode),
            ...validation.communityUnits.map((row) => row.facilityMflCode),
          ]
            .map(key)
            .filter(Boolean),
        ),
      ];

      const allParentFacilities = allParentMflCodes.length
        ? await facilityRepository
            .createQueryBuilder('facility')
            .where('LOWER(TRIM(facility.mflCode)) IN (:...mflCodes)', {
              mflCodes: allParentMflCodes,
            })
            .getMany()
        : [];

      const facilityByMfl = new Map(
        allParentFacilities.map((facility) => [
          key(facility.mflCode),
          facility,
        ]),
      );

      let communityUnitsCreated = 0;
      let communityUnitsSkipped = 0;

      for (const row of validation.communityUnits) {
        if (row.status === 'SKIP') {
          communityUnitsSkipped++;
          continue;
        }

        if (row.status !== 'CREATE') continue;

        const facility = facilityByMfl.get(key(row.facilityMflCode));

        if (!facility) {
          throw new BadRequestException(
            `Parent facility ${row.facilityMflCode} is no longer available. Preview the workbook again.`,
          );
        }

        try {
          await communityUnitRepository.save(
            communityUnitRepository.create({
              facilityId: facility.id,
              name: row.name,
              code: row.code,
              isActive: row.isActive,
            }),
          );
        } catch (error) {
          if (this.isDuplicateEntryError(error)) {
            throw new ConflictException(
              `Community Unit "${row.name}" was created by another request. Preview the workbook again.`,
            );
          }
          throw error;
        }

        communityUnitsCreated++;
      }

      const result = {
        facilities: {
          created: facilitiesCreated,
          skipped: facilitiesSkipped,
          conflicts: 0,
        },
        communityUnits: {
          created: communityUnitsCreated,
          skipped: communityUnitsSkipped,
          conflicts: 0,
        },
      };

      await this.auditService.record(
        {
          module: AuditModule.PLATFORM,
          action: AuditAction.COMPLETED,
          entityType: 'FACILITIES_COMMUNITY_UNITS_IMPORT',
          actorUserId,
          description: 'Facility and Community Unit Excel import completed.',
          afterValues: result,
          metadata: {
            fingerprint: actualFingerprint,
            ...result,
          },
        },
        manager,
      );

      return {
        message: 'Facilities and Community Units import completed.',
        summary: result,
      };
    });
  }

  private isDuplicateEntryError(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) {
      return false;
    }

    const dbError = error as {
      code?: string;
      errno?: number;
      driverError?: {
        code?: string;
        errno?: number;
      };
    };

    const driverError = dbError.driverError ?? dbError;

    return (
      driverError.code === 'ER_DUP_ENTRY' ||
      driverError.errno === 1062
    );
  }

  private countStatuses<T extends { status?: string }>(rows: T[]) {
    return {
      total: rows.length,
      create: rows.filter((row) => row.status === 'CREATE').length,
      skip: rows.filter((row) => row.status === 'SKIP').length,
      conflicts: rows.filter((row) => row.status === 'CONFLICT').length,
    };
  }

  private async parse(buffer: Buffer): Promise<ParsedWorkbook> {
    const workbook = new ExcelJS.Workbook();

    try {
      await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    } catch {
      throw new BadRequestException(
        'The uploaded file is not a valid Excel .xlsx workbook.',
      );
    }

    const facilitySheet = workbook.getWorksheet('Facilities');
    const unitSheet = workbook.getWorksheet('Community Units');

    if (!facilitySheet || !unitSheet) {
      throw new BadRequestException(
        'The workbook must contain "Facilities" and "Community Units" worksheets.',
      );
    }

    const errors: Issue[] = [];

    const readSheet = (
      sheet: ExcelJS.Worksheet,
      expectedHeaders: string[],
      sheetName: string,
    ) => {
      const headerRow = sheet.getRow(1);
      const headers = headerRow.values as ExcelJS.CellValue[];
      const headerMap = new Map<string, number>();

      for (let column = 1; column < headers.length; column++) {
        const header = key(headers[column]);
        if (!header) continue;

        if (headerMap.has(header)) {
          errors.push({
            sheet: sheetName,
            row: 1,
            field: normalize(headers[column]),
            message: `Duplicate column header "${normalize(headers[column])}".`,
          });
          continue;
        }

        headerMap.set(header, column);
      }

      expectedHeaders.forEach((header) => {
        if (!headerMap.has(key(header))) {
          errors.push({
            sheet: sheetName,
            row: 1,
            field: header,
            message: `Required column "${header}" is missing.`,
          });
        }
      });

      const rows: Array<{
        row: number;
        values: Record<string, string>;
        numericCodeFields: string[];
      }> = [];

      const codeFields =
        sheetName === 'Facilities'
          ? ['County Code', 'SubCounty Code', 'MFL Code']
          : ['Facility MFL Code', 'Community Unit Code'];

      sheet.eachRow((excelRow, rowNumber) => {
        if (rowNumber === 1) return;

        const values: Record<string, string> = {};
        const numericCodeFields: string[] = [];

        for (const header of expectedHeaders) {
          const column = headerMap.get(key(header));
          const cell = column ? excelRow.getCell(column) : undefined;

          values[header] = cell ? cellText(cell.value) : '';

          if (
            cell &&
            codeFields.includes(header) &&
            isNumericCellValue(cell.value)
          ) {
            numericCodeFields.push(header);
          }
        }

        if (Object.values(values).every((value) => !value)) return;
        rows.push({ row: rowNumber, values, numericCodeFields });
      });

      return rows;
    };

    const facilityRows = readSheet(
      facilitySheet,
      FACILITY_HEADERS,
      'Facilities',
    );
    const unitRows = readSheet(
      unitSheet,
      COMMUNITY_UNIT_HEADERS,
      'Community Units',
    );

    const facilities: FacilityRow[] = facilityRows.map(
      ({ row, values, numericCodeFields }) => {
      numericCodeFields.forEach((field) => {
        errors.push({
          sheet: 'Facilities',
          row,
          field,
          message: `${field} must be stored as text in Excel, not as a numeric cell. This preserves leading zeroes.`,
        });
      });

      const level = enumValue(FacilityLevel, values['Facility Level']);
      const type = values['Facility Type']
        ? enumValue(FacilityType, values['Facility Type'])
        : null;
      const ownership = values['Ownership']
        ? enumValue(FacilityOwnership, values['Ownership'])
        : null;
      const active = parseBoolean(values.Active);

      const required: Array<[string, string]> = [
        ['County Code', values['County Code']],
        ['SubCounty Code', values['SubCounty Code']],
        ['Facility Name', values['Facility Name']],
        ['MFL Code', values['MFL Code']],
        ['Facility Level', values['Facility Level']],
      ];

      required.forEach(([field, value]) => {
        if (!value) {
          errors.push({
            sheet: 'Facilities',
            row,
            field,
            message: `${field} is required.`,
          });
        }
      });

      if (values['Facility Level'] && !level) {
        errors.push({
          sheet: 'Facilities',
          row,
          field: 'Facility Level',
          message: 'Invalid facility level.',
        });
      }
      if (values['Facility Type'] && !type) {
        errors.push({
          sheet: 'Facilities',
          row,
          field: 'Facility Type',
          message: 'Invalid facility type.',
        });
      }
      if (values.Ownership && !ownership) {
        errors.push({
          sheet: 'Facilities',
          row,
          field: 'Ownership',
          message: 'Invalid facility ownership.',
        });
      }
      if (active === null) {
        errors.push({
          sheet: 'Facilities',
          row,
          field: 'Active',
          message: 'Use Yes/No, True/False, or 1/0.',
        });
      }

      return {
        row,
        countyCode: values['County Code'],
        subCountyCode: values['SubCounty Code'],
        name: values['Facility Name'],
        mflCode: values['MFL Code'],
        level: level ?? FacilityLevel.LEVEL_2,
        type,
        ownership,
        isActive: active ?? true,
      };
      },
    );

    const communityUnits: CommunityUnitRow[] = unitRows.map(
      ({ row, values, numericCodeFields }) => {
      numericCodeFields.forEach((field) => {
        errors.push({
          sheet: 'Community Units',
          row,
          field,
          message: `${field} must be stored as text in Excel, not as a numeric cell. This preserves leading zeroes.`,
        });
      });
      const active = parseBoolean(values.Active);

      if (!values['Facility MFL Code']) {
        errors.push({
          sheet: 'Community Units',
          row,
          field: 'Facility MFL Code',
          message: 'Facility MFL Code is required.',
        });
      }
      if (!values['Community Unit Name']) {
        errors.push({
          sheet: 'Community Units',
          row,
          field: 'Community Unit Name',
          message: 'Community Unit Name is required.',
        });
      }
      if (active === null) {
        errors.push({
          sheet: 'Community Units',
          row,
          field: 'Active',
          message: 'Use Yes/No, True/False, or 1/0.',
        });
      }

      return {
        row,
        facilityMflCode: values['Facility MFL Code'],
        name: values['Community Unit Name'],
        code: values['Community Unit Code'] || null,
        isActive: active ?? true,
      };
      },
    );

    const facilityMfls = new Set<string>();
    for (const row of facilities) {
      if (!row.mflCode) continue;
      const normalizedMflCode = key(row.mflCode);
      if (facilityMfls.has(normalizedMflCode)) {
        errors.push({
          sheet: 'Facilities',
          row: row.row,
          field: 'MFL Code',
          message: `MFL code "${row.mflCode}" appears more than once in this workbook.`,
        });
      }
      facilityMfls.add(normalizedMflCode);
    }

    const unitKeys = new Set<string>();
    for (const row of communityUnits) {
      if (!row.facilityMflCode || !row.name) continue;
      const unitKey = `${key(row.facilityMflCode)}:${key(row.name)}`;
      if (unitKeys.has(unitKey)) {
        errors.push({
          sheet: 'Community Units',
          row: row.row,
          field: 'Community Unit Name',
          message: 'This Community Unit appears more than once for the same facility.',
        });
      }
      unitKeys.add(unitKey);
    }

    return { facilities, communityUnits, errors };
  }

  private async validate(
    parsed: ParsedWorkbook,
    manager: EntityManager,
  ): Promise<ParsedWorkbook> {
    const errors = [...parsed.errors];
    const facilityRows = parsed.facilities.map((row) => ({ ...row }));
    const unitRows = parsed.communityUnits.map((row) => ({ ...row }));

    const countyCodes = [
      ...new Set(facilityRows.map((row) => row.countyCode).filter(Boolean)),
    ];
    const subCountyCodes = [
      ...new Set(facilityRows.map((row) => row.subCountyCode).filter(Boolean)),
    ];
    const allMflCodes = [
      ...new Set([
        ...facilityRows.map((row) => row.mflCode),
        ...unitRows.map((row) => row.facilityMflCode),
      ].filter(Boolean)),
    ];

    const countyRepository = manager.getRepository(County);
    const subCountyRepository = manager.getRepository(SubCounty);
    const facilityRepository = manager.getRepository(Facility);
    const unitRepository = manager.getRepository(CommunityUnit);

    const counties = countyCodes.length
      ? await countyRepository.find({
          where: { code: In(countyCodes) },
        })
      : [];

    const countyByCode = new Map(
      counties.map((county) => [county.code, county]),
    );

    const subCounties = subCountyCodes.length
      ? await subCountyRepository.find({
          where: { code: In(subCountyCodes) },
        })
      : [];

    const subCountyByCode = new Map(
      subCounties.map((subCounty) => [subCounty.code, subCounty]),
    );

    for (const row of facilityRows) {
      const county = countyByCode.get(row.countyCode);
      const subCounty = subCountyByCode.get(row.subCountyCode);

      if (!county) {
        errors.push({
          sheet: 'Facilities',
          row: row.row,
          field: 'County Code',
          message: `County code "${row.countyCode}" does not exist.`,
        });
      }

      if (!subCounty) {
        errors.push({
          sheet: 'Facilities',
          row: row.row,
          field: 'SubCounty Code',
          message: `SubCounty code "${row.subCountyCode}" does not exist.`,
        });
      } else if (county && subCounty.countyId !== county.id) {
        errors.push({
          sheet: 'Facilities',
          row: row.row,
          field: 'SubCounty Code',
          message: 'The SubCounty does not belong to the supplied County.',
        });
      }
    }

    // Load all facilities referenced by either worksheet. This is important:
    // a Community Unit may refer to an existing facility without repeating it
    // on the Facilities worksheet.
    const normalizedMflCodes = [
      ...new Set(allMflCodes.map(key).filter(Boolean)),
    ];

    const existingFacilities = normalizedMflCodes.length
      ? await facilityRepository
          .createQueryBuilder('facility')
          .where('LOWER(TRIM(facility.mflCode)) IN (:...mflCodes)', {
            mflCodes: normalizedMflCodes,
          })
          .getMany()
      : [];

    const existingFacilityByMfl = new Map(
      existingFacilities.map((facility) => [key(facility.mflCode), facility]),
    );

    const facilityRowsByMfl = new Map(
      facilityRows.map((row) => [key(row.mflCode), row]),
    );

    for (const row of facilityRows) {
      const existing = existingFacilityByMfl.get(key(row.mflCode));

      if (!existing) {
        row.status = 'CREATE';
        continue;
      }

      const subCounty = subCountyByCode.get(row.subCountyCode);

      const identical =
        key(existing.name) === key(row.name) &&
        existing.subCountyId === subCounty?.id &&
        existing.level === row.level &&
        existing.type === row.type &&
        existing.ownership === row.ownership &&
        existing.isActive === row.isActive;

      row.status = identical ? 'SKIP' : 'CONFLICT';
    }

    // A Community Unit cannot be attached to a facility whose MFL row
    // conflicts with the existing facility record.
    const conflictingMflCodes = new Set(
      facilityRows
        .filter((row) => row.status === 'CONFLICT')
        .map((row) => key(row.mflCode)),
    );

    for (const row of unitRows) {
      if (conflictingMflCodes.has(key(row.facilityMflCode))) {
        row.status = 'CONFLICT';
        errors.push({
          sheet: 'Community Units',
          row: row.row,
          field: 'Facility MFL Code',
          message:
            `Parent facility ${row.facilityMflCode} conflicts with the Facilities worksheet. Its Community Units cannot be imported.`,
        });
        continue;
      }

      if (!existingFacilityByMfl.has(key(row.facilityMflCode))) {
        const workbookFacility = facilityRowsByMfl.get(
          key(row.facilityMflCode),
        );

        if (!workbookFacility || workbookFacility.status !== 'CREATE') {
          row.status = 'CONFLICT';
          errors.push({
            sheet: 'Community Units',
            row: row.row,
            field: 'Facility MFL Code',
            message:
              `Facility MFL code "${row.facilityMflCode}" is not an existing facility or a valid new facility in the Facilities worksheet.`,
          });
        }
      }
    }

    // Inspect existing Community Units, including soft-deleted rows.
    const existingFacilityIds = existingFacilities.map(
      (facility) => facility.id,
    );

    const existingUnits = existingFacilityIds.length
      ? await unitRepository
          .createQueryBuilder('unit')
          .withDeleted()
          .where('unit.facilityId IN (:...facilityIds)', {
            facilityIds: existingFacilityIds,
          })
          .getMany()
      : [];

    const facilityIdByMfl = new Map(
      existingFacilities.map((facility) => [
        key(facility.mflCode),
        facility.id,
      ]),
    );

    const unitByParentAndName = new Map(
      existingUnits.map((unit) => [
        `${unit.facilityId}:${key(unit.name)}`,
        unit,
      ]),
    );

    for (const row of unitRows) {
      if (row.status === 'CONFLICT') continue;

      const facilityId = facilityIdByMfl.get(key(row.facilityMflCode));

      // New facilities cannot already have Community Units in the database.
      if (!facilityId) {
        row.status = 'CREATE';
        continue;
      }

      const existing = unitByParentAndName.get(
        `${facilityId}:${key(row.name)}`,
      );

      if (!existing) {
        row.status = 'CREATE';
        continue;
      }

      const identical =
        !existing.deletedAt &&
        existing.name === row.name &&
        existing.code === row.code &&
        existing.isActive === row.isActive;

      row.status = identical ? 'SKIP' : 'CONFLICT';
    }

    for (const row of unitRows) {
      if (row.status !== 'CREATE') continue;

      const existingParent = existingFacilityByMfl.get(
        key(row.facilityMflCode),
      );
      const workbookParent = facilityRowsByMfl.get(
        key(row.facilityMflCode),
      );

      const parentIsInactive = existingParent
        ? !existingParent.isActive
        : workbookParent
          ? !workbookParent.isActive
          : false;

      if (parentIsInactive) {
        row.status = 'CONFLICT';
        errors.push({
          sheet: 'Community Units',
          row: row.row,
          field: 'Facility MFL Code',
          message: `Community Unit cannot be created under inactive facility "${row.facilityMflCode}". Activate the facility first.`,
        });
      }
    }

    return {
      facilities: facilityRows,
      communityUnits: unitRows,
      errors,
    };
  }

}
