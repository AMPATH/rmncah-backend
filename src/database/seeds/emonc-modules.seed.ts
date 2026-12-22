
import { copyFile, mkdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

import type { EntityManager } from 'typeorm';

import dataSource from '../data-source.js';

import { TrainingModule } from '../../emonc/modules/training-modules/entities/training-module.entity.js';
import { ModuleSection } from '../../emonc/modules/module-sections/entities/module-section.entity.js';
import { LearningMaterial } from '../../emonc/modules/learning-materials/entities/learning-material.entity.js';

import { TrainingModuleStatus } from '../../emonc/modules/training-modules/enum/training-module-status.enum.js';
import { LearningMaterialType } from '../../emonc/modules/learning-materials/enums/learning-material-type.enum.js';

const ROOT = process.cwd();

const PDF_DIRECTORY = join(
  ROOT,
  'src/database/seeds/data/emonc-modules/slides',
);

const EXTRACTED_TEXT_FILE = join(
  ROOT,
  'src/database/seeds/data/emonc-modules/pdf-extracted-text.txt',
);

const UPLOAD_DIRECTORY = join(
  ROOT,
  'uploads/learning-materials',
);

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const MODULE_GROUPS = [
  { prefix: '01-', title: 'INTRODUCTION' },
  { prefix: '02-', title: 'ANTEPARTUM HAEMORRHAGE' },
  { prefix: '03-', title: 'PROLONGED AND OBSTRUCTED LABOUR' },
  { prefix: '04-', title: 'LABOUR CARE GUIDE USE AND INTERPRETATION' },
  { prefix: '05-', title: 'ACTIVE MANAGEMENT OF THE THIRD STAGE OF LABOR (AMTSL)' },
  { prefix: '06-', title: 'POSTPARTUM HEMORRHAGE (PPH)' },
  { prefix: '07-', title: 'MANAGEMENT OF CORD PROLAPSE' },
  { prefix: '08-', title: 'VAGINAL BREECH DELIVERY' },
  { prefix: '09-', title: 'SHOULDER DYSTOCIA' },
  { prefix: '10-', title: 'VACUUM DELIVERY' },
  { prefix: '11-', title: 'PRE-ECLAMPSIA AND ECLAMPSIA' },
  { prefix: '12-', title: 'MANAGEMENT OF MATERNAL SHOCK' },
  { prefix: '13-', title: 'NEONATAL RESUSCITATION' },
] as const;

interface PdfSource {
  fileName: string;
  title: string;
  modulePrefix: string;
}

function extractPageOneTitle(block: string, fileName: string): string {
  const pageMatch = block.match(
    /--- PAGE 1 ---\r?\n([\s\S]*?)(?=\r?\n--- PAGE \d+ ---|\r?\n={20,}|$)/,
  );

  if (!pageMatch) {
    throw new Error(`Page 1 text not found for ${fileName}`);
  }

  const lines = pageMatch[1]
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const meaningfulLines = lines.filter((line) => {
    if (/^\d+$/.test(line)) return false;
    if (/^MODULE\s+\d+$/i.test(line)) return false;
    if (/^\(?\d+\s*(MINUTES?|MINS?)\)?$/i.test(line)) return false;
    if (/^\d{1,3}\s*(MINUTES?|MINS?)$/i.test(line)) return false;

    return true;
  });

  if (meaningfulLines.length === 0) {
    throw new Error(`No usable title found for ${fileName}`);
  }

  const titleLines = [meaningfulLines[0]];

  if (meaningfulLines[0] === meaningfulLines[0].toUpperCase()) {
    for (const line of meaningfulLines.slice(1, 3)) {
      if (/^[â€¢â—â–ª]/.test(line)) break;
      if (/^\d+$/.test(line)) break;
      if (/^\(?\d+\s*(MINUTES?|MINS?)\)?$/i.test(line)) break;

      if (
        line === line.toUpperCase() ||
        line.includes('(EmONC)')
      ) {
        titleLines.push(line);
      } else {
        break;
      }
    }
  }

  return titleLines.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Explicit corrections for headings that were truncated or
 * incorrectly extracted from the original PDF text.
 *
 * All other section titles remain sourced from the extracted PDFs.
 */
const SECTION_TITLE_OVERRIDES: Record<string, string> = {
  '13-neonatal-resuscitation-s07.pdf':
    'Assess ABCDE fully with frequent reassessment every 2 minutes',

  '13-neonatal-resuscitation-s08.pdf':
    'Neonatal hypothermia',
};

function parsePdfSources(extractedText: string): PdfSource[] {
  const blocks = extractedText.split(
    /\r?\n(?=={20,}\r?\nFILE: )/,
  );

  const sources: PdfSource[] = [];

  for (const block of blocks) {
    const fileMatch = block.match(/^={20,}\r?\nFILE: ([^\r\n]+)/);

    if (!fileMatch) continue;

    const fileName = fileMatch[1].trim();

    if (!fileName.toLowerCase().endsWith('.pdf')) continue;

    const group = MODULE_GROUPS.find((item) =>
      fileName.startsWith(item.prefix),
    );

    if (!group) {
      throw new Error(`No module group configured for ${fileName}`);
    }

    const extractedTitle = extractPageOneTitle(block, fileName);

    const title =
      SECTION_TITLE_OVERRIDES[fileName] ?? extractedTitle;

    sources.push({
      fileName,
      title,
      modulePrefix: group.prefix,
    });
  }

  return sources;
}

/**
 * Validate every source PDF before copying any files.
 * This prevents a missing or oversized PDF from being discovered
 * halfway through the seeding process.
 */
async function validatePdfFiles(sources: PdfSource[]): Promise<void> {
  for (const source of sources) {
    const originalPath = join(PDF_DIRECTORY, source.fileName);

    let fileInfo;

    try {
      fileInfo = await stat(originalPath);
    } catch {
      throw new Error(`Source PDF not found: ${originalPath}`);
    }

    if (!fileInfo.isFile()) {
      throw new Error(`Source path is not a file: ${originalPath}`);
    }

    if (fileInfo.size > MAX_FILE_SIZE) {
      throw new Error(
        `${source.fileName} exceeds the 5 MB upload limit.`,
      );
    }
  }

  console.log(`Validated all ${sources.length} source PDFs.`);
}

async function preparePdfFiles(sources: PdfSource[]): Promise<void> {
  await mkdir(UPLOAD_DIRECTORY, { recursive: true });

  for (const source of sources) {
    const originalPath = join(PDF_DIRECTORY, source.fileName);
    const destinationPath = join(UPLOAD_DIRECTORY, source.fileName);

    await copyFile(originalPath, destinationPath);
  }

  console.log(
    `Copied ${sources.length} PDFs into uploads/learning-materials.`,
  );
}

async function seedModules(
  manager: EntityManager,
  sources: PdfSource[],
): Promise<void> {
  const moduleRepository = manager.getRepository(TrainingModule);
  const sectionRepository = manager.getRepository(ModuleSection);
  const materialRepository = manager.getRepository(LearningMaterial);

  let totalSections = 0;
  let totalMaterials = 0;

  for (const [moduleIndex, group] of MODULE_GROUPS.entries()) {
    const moduleSources = sources.filter(
      (source) => source.modulePrefix === group.prefix,
    );

    if (moduleSources.length === 0) {
      throw new Error(`No PDFs found for module ${group.title}`);
    }

    let trainingModule = await moduleRepository.findOne({
      where: { title: group.title },
    });

    if (!trainingModule) {
      trainingModule = moduleRepository.create({
        title: group.title,
        description: '',
        learningObjectives: null,
        estimatedDurationMinutes: null,
        status: TrainingModuleStatus.DRAFT,
        publishedAt: null,
      });

      trainingModule = await moduleRepository.save(trainingModule);
    }

    console.log(
      `\nModule ${moduleIndex + 1}/${MODULE_GROUPS.length}: ${group.title}`,
    );

    for (const [sectionIndex, source] of moduleSources.entries()) {
      const displayOrder = sectionIndex + 1;

      // Identify sections by their position within the module.
      // This preserves separate sections even when titles repeat.
      let section = await sectionRepository.findOne({
        where: {
          trainingModuleId: trainingModule.id,
          displayOrder,
        },
      });

      if (!section) {
        section = sectionRepository.create({
          title: source.title,
          description: null,
          displayOrder,
          isActive: true,
          trainingModuleId: trainingModule.id,
          content: null,
        });
      } else {
        section.title = source.title;
        section.displayOrder = displayOrder;
        section.isActive = true;
      }

      section = await sectionRepository.save(section);
      totalSections++;

      const fileUrl = `/uploads/learning-materials/${source.fileName}`;

      let material = await materialRepository.findOne({
        where: {
          trainingModuleId: trainingModule.id,
          fileName: source.fileName,
        },
      });

      const fileInfo = await stat(
        join(UPLOAD_DIRECTORY, source.fileName),
      );

      const materialData = {
        title: source.title,
        description: null,
        type: LearningMaterialType.SLIDES,
        fileUrl,
        fileName: source.fileName,
        mimeType: 'application/pdf',
        fileSize: fileInfo.size,
        externalUrl: null,
        durationSeconds: null,
        isRequired: true,
        displayOrder,
        isActive: true,
        trainingModuleId: trainingModule.id,
      };

      if (!material) {
        material = materialRepository.create(materialData);
      } else {
        Object.assign(material, materialData);
      }

      await materialRepository.save(material);
      totalMaterials++;

      console.log(`  ${displayOrder}. ${source.title}`);
    }
  }

  console.log('\nSeeding summary:');
  console.log(`Modules: ${MODULE_GROUPS.length}`);
  console.log(`Sections processed: ${totalSections}`);
  console.log(`PDF materials processed: ${totalMaterials}`);
}

async function seedEmoncModules(): Promise<void> {
  try {
    console.log('Starting EmONC curriculum seeding...');

    const extractedText = await readFile(
      EXTRACTED_TEXT_FILE,
      'utf-8',
    );

    const sources = parsePdfSources(extractedText);

    if (sources.length !== 73) {
      throw new Error(
        `Expected 73 PDF records but found ${sources.length}.`,
      );
    }

    console.log(`Verified ${sources.length} PDF records.`);

    // Validate all source files before copying or touching the database.
    await validatePdfFiles(sources);

    // Copy PDFs into the local upload directory.
    await preparePdfFiles(sources);

    await dataSource.initialize();

    await dataSource.transaction(async (manager) => {
      await seedModules(manager, sources);
    });

    console.log('\nEmONC curriculum seeding completed successfully.');
  } catch (error: unknown) {
    console.error('\nEmONC curriculum seeding failed:', error);
    process.exitCode = 1;
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

void seedEmoncModules();
