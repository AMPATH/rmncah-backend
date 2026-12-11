/**
 * Generates Trans Nzoia facility and Community Unit seed JSON from Excel.
 *
 * Reads:
 *   data/import/trans-nzoia-source.xlsx
 *   data/sub-counties.json
 *
 * Writes:
 *   data/facilities/trans-nzoia.json
 *   data/community-units/trans-nzoia.json
 *
 * This script does not access MySQL or modify Uasin Gishu seed data.
 * All validation must pass before output files are replaced.
 *
 * Usage:
 *   npm run generate:facility-data
 *   npm run generate:facility-data -- --dry-run
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'fs';
import { basename, dirname, resolve } from 'path';
import XLSX from 'xlsx';

const DATA_DIR = resolve(process.cwd(), 'src/database/seeds/data');
const SOURCE_FILE = resolve(DATA_DIR, 'import/trans-nzoia-source.xlsx');
const SUB_COUNTIES_FILE = resolve(DATA_DIR, 'sub-counties.json');
const OUT_FACILITIES = resolve(DATA_DIR, 'facilities/trans-nzoia.json');
const OUT_COMMUNITY_UNITS = resolve(
  DATA_DIR,
  'community-units/trans-nzoia.json',
);

const MAIN_SHEET = 'Facilities and CUs';
const UNIQUE_SHEET = 'Unique facilities';
const COUNTY_CODE = '026';

// Keep these values aligned with the application's Facility enums.
const VALID_LEVELS = ['Level 2', 'Level 3', 'Level 4', 'Level 5', 'Level 6'];
const VALID_TYPES = [
  'Dispensary',
  'Medical Clinic',
  'Health Centre',
  'Nursing Home',
  'Sub-County Hospital',
  'County Referral Hospital',
  'National Referral Hospital',
];
const VALID_OWNERSHIPS = ['Public', 'Private', 'Faith Based', 'NGO', 'Other'];

const FACILITY_NAME_OVERRIDES: Record<string, string> = {
  '22575': 'Kayos Dispensary',
};

const COMMUNITY_UNIT_EXCLUSIONS: Array<{ mflCode: string; name: string }> = [];

const REQUIRED_MAIN_COLUMNS = [
  'County',
  'Sub County',
  'Health Facility Name',
  'Community Unit',
  'MFL Code',
  'Facility Level',
  'Facility Type',
  'Ownership',
];
const REQUIRED_UNIQUE_COLUMNS = [
  'Health Facility Name',
  'MFL Code',
  'Facility Level',
  'Facility Type',
  'Ownership',
];

interface FacilitySeed {
  name: string;
  mflCode: string;
  countyCode: string;
  subCountyCode: string;
  level: string;
  type: string;
  ownership: string;
  isActive: boolean;
}

interface CommunityUnitSeed {
  name: string;
  facilityMflCode: string;
}

interface SubCountySeed {
  name: string;
  code: string;
  countyCode: string;
}

type SheetRow = Record<string, unknown>;

const errors: string[] = [];
const warnings: string[] = [];

const clean = (value: unknown): string =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();

const normalized = (value: unknown): string => clean(value).toLowerCase();

/** "Cherangany Sub County" / "CHERANGANY" -> "cherangany" */
const subCountyKey = (value: unknown): string =>
  clean(value)
    .replace(/\s+sub[\s-]*county$/i, '')
    .toLowerCase();

function loadSubCountyCodes(): Map<string, string> {
  if (!existsSync(SUB_COUNTIES_FILE)) {
    throw new Error(`SubCounty seed file not found: ${SUB_COUNTIES_FILE}`);
  }

  const rows = JSON.parse(
    readFileSync(SUB_COUNTIES_FILE, 'utf8'),
  ) as SubCountySeed[];
  const mapping = new Map<string, string>();

  for (const row of rows) {
    if (clean(row.countyCode) !== COUNTY_CODE) continue;

    const name = subCountyKey(row.name);
    const code = clean(row.code);

    if (!name || !/^\d+$/.test(code)) {
      errors.push(
        `Invalid Trans Nzoia SubCounty record: ${JSON.stringify(row)}`,
      );
      continue;
    }
    if (mapping.has(name)) {
      errors.push(`Duplicate Trans Nzoia SubCounty name "${row.name}"`);
      continue;
    }
    mapping.set(name, code);
  }

  if (mapping.size === 0) {
    errors.push(
      `No SubCounty records with countyCode "${COUNTY_CODE}" found in sub-counties.json`,
    );
  }
  return mapping;
}

/**
 * Read the first worksheet row as headers so missing columns are detected
 * even when a worksheet contains headers but no data rows.
 */
function readSheet(
  workbook: XLSX.WorkBook,
  sheetName: string,
  requiredColumns: string[],
): SheetRow[] {
  const worksheet = workbook.Sheets[sheetName];
  if (!worksheet) {
    errors.push(
      `Worksheet "${sheetName}" not found. Available: ${workbook.SheetNames.join(', ')}`,
    );
    return [];
  }

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: '',
    raw: false,
  });
  const headers = (matrix[0] ?? []).map(clean);

  for (const column of requiredColumns) {
    if (!headers.includes(column)) {
      errors.push(`Sheet "${sheetName}" is missing column "${column}"`);
    }
  }
  if (new Set(headers).size !== headers.length) {
    errors.push(`Sheet "${sheetName}" contains duplicate column headers`);
  }

  return matrix
    .slice(1)
    .map((values) =>
      Object.fromEntries(
        headers.map((header, index) => [header, values[index] ?? '']),
      ),
    );
}

/** Prefer the source spelling with the most uppercase characters. */
function pickDisplayName(variants: string[]): string {
  const score = (value: string) => (value.match(/[A-Z]/g) ?? []).length;
  return variants.reduce((best, value) =>
    score(value) > score(best) ? value : best,
  );
}

/** Stage both files as .tmp first so a failure cannot leave one half-written. */
function writeOutputs(
  facilities: FacilitySeed[],
  communityUnits: CommunityUnitSeed[],
): void {
  const outputs: Array<[string, unknown]> = [
    [OUT_FACILITIES, facilities],
    [OUT_COMMUNITY_UNITS, communityUnits],
  ];
  const staged: Array<{ temporary: string; target: string }> = [];

  try {
    for (const [target, data] of outputs) {
      mkdirSync(dirname(target), { recursive: true });
      const temporary = `${target}.tmp`;
      writeFileSync(temporary, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
      staged.push({ temporary, target });
    }
    for (const file of staged) {
      renameSync(file.temporary, file.target);
      console.log(`Wrote ${basename(file.target)}`);
    }
  } finally {
    for (const file of staged) {
      if (existsSync(file.temporary)) unlinkSync(file.temporary);
    }
  }
}

function main(): void {
  const dryRun = process.argv.includes('--dry-run');

  if (!existsSync(SOURCE_FILE)) {
    console.error(`Source workbook not found: ${SOURCE_FILE}`);
    process.exit(1);
  }

  let subCountyCodes: Map<string, string>;
  let workbook: XLSX.WorkBook;
  try {
    subCountyCodes = loadSubCountyCodes();
    workbook = XLSX.readFile(SOURCE_FILE);
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }

  const mainRows = readSheet(workbook, MAIN_SHEET, REQUIRED_MAIN_COLUMNS);
  const uniqueRows = readSheet(workbook, UNIQUE_SHEET, REQUIRED_UNIQUE_COLUMNS);
  if (errors.length) return finish(dryRun, [], []);

  // ---- Facilities --------------------------------------------------------
  const facilities = new Map<string, FacilitySeed>();
  const facilityNameVariants = new Map<string, Set<string>>();

  mainRows.forEach((row, index) => {
    const line = index + 2; // header is row 1
    const mflCode = clean(row['MFL Code']);
    const rawName = clean(row['Health Facility Name']);
    const countyName = clean(row['County']);
    const subCountyName = subCountyKey(row['Sub County']);
    const level = clean(row['Facility Level']);
    const type = clean(row['Facility Type']);
    const ownership = clean(row['Ownership']);

    if (!/^\d+$/.test(mflCode)) {
      errors.push(`Row ${line}: invalid MFL code "${mflCode}"`);
      return;
    }
    if (!rawName)
      errors.push(`Row ${line}: blank facility name (MFL ${mflCode})`);

    // Workbook says "Trans Nzoia County"; accept it with or without the suffix.
    if (!/^trans nzoia( county)?$/i.test(countyName)) {
      errors.push(
        `Row ${line}: unexpected County "${countyName}" (MFL ${mflCode})`,
      );
    }

    const subCountyCode = subCountyCodes.get(subCountyName);
    if (!subCountyCode) {
      errors.push(
        `Row ${line}: unknown SubCounty "${subCountyName}" (MFL ${mflCode})`,
      );
    }
    if (!VALID_LEVELS.includes(level))
      errors.push(`Row ${line}: invalid level "${level}" (MFL ${mflCode})`);
    if (!VALID_TYPES.includes(type))
      errors.push(`Row ${line}: invalid type "${type}" (MFL ${mflCode})`);
    if (!VALID_OWNERSHIPS.includes(ownership))
      errors.push(
        `Row ${line}: invalid ownership "${ownership}" (MFL ${mflCode})`,
      );

    if (!facilityNameVariants.has(mflCode)) {
      facilityNameVariants.set(mflCode, new Set());
    }
    facilityNameVariants.get(mflCode)!.add(rawName);

    const candidate: FacilitySeed = {
      name: rawName,
      mflCode,
      countyCode: COUNTY_CODE,
      subCountyCode: subCountyCode ?? '',
      level,
      type,
      ownership,
      isActive: true,
    };

    const existing = facilities.get(mflCode);
    if (!existing) {
      facilities.set(mflCode, candidate);
      return;
    }
    for (const field of [
      'subCountyCode',
      'level',
      'type',
      'ownership',
    ] as const) {
      if (existing[field] !== candidate[field]) {
        errors.push(`MFL ${mflCode}: conflicting ${field} at row ${line}`);
      }
    }
  });

  // Resolve known spelling differences explicitly; unexplained conflicts fail.
  for (const [mflCode, variants] of facilityNameVariants) {
    const facility = facilities.get(mflCode);
    if (!facility) continue;
    const override = FACILITY_NAME_OVERRIDES[mflCode];

    if (variants.size > 1 && !override) {
      errors.push(
        `MFL ${mflCode}: conflicting facility names: ${[...variants].join(' | ')}`,
      );
    }
    if (override) {
      if (variants.size > 1 || !variants.has(override)) {
        warnings.push(
          `MFL ${mflCode}: applying approved name "${override}" (source had: ${[...variants].join(' | ')})`,
        );
      }
      facility.name = override;
    }
  }

  const uniqueMflCodes = new Set<string>();
  for (const row of uniqueRows) {
    const mfl = clean(row['MFL Code']);
    if (!/^\d+$/.test(mfl)) {
      errors.push(`"${UNIQUE_SHEET}": invalid MFL code "${mfl}"`);
      continue;
    }
    if (uniqueMflCodes.has(mfl) && !FACILITY_NAME_OVERRIDES[mfl]) {
      errors.push(`"${UNIQUE_SHEET}": duplicate MFL code ${mfl}`);
      continue;
    }
    uniqueMflCodes.add(mfl);

    const facility = facilities.get(mfl);
    if (!facility) {
      errors.push(
        `"${UNIQUE_SHEET}": MFL ${mfl} is absent from "${MAIN_SHEET}"`,
      );
      continue;
    }
    if (
      clean(row['Facility Level']) !== facility.level ||
      clean(row['Facility Type']) !== facility.type ||
      clean(row['Ownership']) !== facility.ownership
    ) {
      errors.push(`MFL ${mfl}: attributes differ between the two worksheets`);
    }
  }
  for (const mfl of facilities.keys()) {
    if (!uniqueMflCodes.has(mfl)) {
      errors.push(`MFL ${mfl} is missing from "${UNIQUE_SHEET}"`);
    }
  }

  // ---- Community Units ---------------------------------------------------
  const exclusions = new Set(
    COMMUNITY_UNIT_EXCLUSIONS.map(
      (item) => `${item.mflCode}|${normalized(item.name)}`,
    ),
  );
  const cuGroups = new Map<
    string,
    { mflCode: string; variants: string[]; rows: number }
  >();

  mainRows.forEach((row, index) => {
    const line = index + 2;
    const mflCode = clean(row['MFL Code']);
    const name = clean(row['Community Unit']);

    if (!name) {
      errors.push(`Row ${line}: blank Community Unit (MFL ${mflCode || '?'})`);
      return;
    }
    if (!facilities.has(mflCode)) return; // already reported

    const groupKey = `${mflCode}|${normalized(name)}`;
    if (exclusions.has(groupKey)) return;

    const group = cuGroups.get(groupKey) ?? { mflCode, variants: [], rows: 0 };
    group.rows += 1;
    if (!group.variants.includes(name)) group.variants.push(name);
    cuGroups.set(groupKey, group);
  });

  const communityUnits: CommunityUnitSeed[] = [];
  let mergedRows = 0;
  for (const group of cuGroups.values()) {
    const name = pickDisplayName(group.variants);
    if (group.rows > 1) {
      mergedRows += group.rows - 1;
      warnings.push(
        `MFL ${group.mflCode}: merged ${group.rows} source rows into "${name}"` +
          (group.variants.length > 1
            ? ` (spellings: ${group.variants.join(' | ')})`
            : ''),
      );
    }
    communityUnits.push({ name, facilityMflCode: group.mflCode });
  }

  // ---- Stable output order -----------------------------------------------
  const facilityList = [...facilities.values()].sort(
    (a, b) => Number(a.mflCode) - Number(b.mflCode),
  );
  communityUnits.sort(
    (a, b) =>
      Number(a.facilityMflCode) - Number(b.facilityMflCode) ||
      a.name.localeCompare(b.name),
  );

  // ---- Summary -----------------------------------------------------------
  console.log('\n=== Trans Nzoia facility data generation ===');
  console.log(`Source rows:              ${mainRows.length}`);
  console.log(`Unique facilities:        ${facilityList.length}`);
  console.log(`Unique Community Units:   ${communityUnits.length}`);
  console.log(`Duplicate CU rows merged: ${mergedRows}`);
  console.log('Facilities per SubCounty:');
  for (const [name, code] of subCountyCodes) {
    const count = facilityList.filter((f) => f.subCountyCode === code).length;
    console.log(`  ${code} ${name}: ${count}`);
  }

  finish(dryRun, facilityList, communityUnits);
}

function finish(
  dryRun: boolean,
  facilities: FacilitySeed[],
  communityUnits: CommunityUnitSeed[],
): void {
  if (warnings.length) {
    console.log(`\nWarnings (${warnings.length}):`);
    warnings.forEach((warning) => console.log(`  - ${warning}`));
  }
  if (errors.length) {
    console.error(`\nValidation FAILED (${errors.length} error(s)):`);
    errors.forEach((error) => console.error(`  x ${error}`));
    console.error('No output files were written.');
    process.exit(1);
  }
  if (dryRun) {
    console.log('\nDry run passed. No files were written.');
    return;
  }

  writeOutputs(facilities, communityUnits);
}

main();
