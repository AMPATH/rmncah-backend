import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { envValidationSchema } from '../../config/env.validation.js';
import type { EntityManager } from 'typeorm';

import dataSource from '../data-source.js';

import { FileStorageModule } from '../../shared/file-storage/file-storage.module.js';
import { FileStorageService } from '../../shared/file-storage/file-storage.service.js';

import { TrainingModule } from '../../emonc/modules/training-modules/entities/training-module.entity.js';
import { ModuleSection } from '../../emonc/modules/module-sections/entities/module-section.entity.js';
import { TrainingModuleStatus } from '../../emonc/modules/training-modules/enum/training-module-status.enum.js';

const ROOT = process.cwd();

const PDF_DIRECTORY = join(
  ROOT,
  'src/database/seeds/data/emonc-modules/slides',
);

const EXTRACTED_TEXT_FILE = join(
  ROOT,
  'src/database/seeds/data/emonc-modules/pdf-extracted-text.txt',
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

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      validationSchema: envValidationSchema,
    }),
    FileStorageModule,
  ],
})
class CurriculumSeedModule {}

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

const SECTION_TITLE_OVERRIDES: Record<string, string> = {
  '01-introduction-mentorship-communication-rmc-s07.pdf':
    'Effective Communication in Obstetric and Newborn Emergencies',

  '02-antepartum-haemorrhage-s04.pdf':
    'Comparison of Placenta Praevia and Abruptio Placenta',

  '04-labour-care-guide-s03.pdf':
    'Section 1: Identifying information and labour characteristics at admission',

  '05-active-management-third-stage-s04.pdf':
    'Heat-Stable Carbetocin in the Prevention of Postpartum Haemorrhage',

  '06-postpartum-haemorrhage-s07.pdf':
    'Vaginal and Surgical Procedures While in the NASG',

  '06-postpartum-haemorrhage-s09.pdf':
    'Cleaning and Folding the NASG',

  '06-postpartum-haemorrhage-s10.pdf':
    'Keeping the Woman Safe in the NASG',

  '13-neonatal-resuscitation-s02.pdf':
    'The Golden Minute',

  '13-neonatal-resuscitation-s03.pdf':
    'Resuscitation Algorithm: Airway',

  '13-neonatal-resuscitation-s04.pdf':
    'Resuscitation Algorithm: Breathing',

  '13-neonatal-resuscitation-s05.pdf':
    'Resuscitation Algorithm: Circulation',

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
    const title = SECTION_TITLE_OVERRIDES[fileName] ?? extractedTitle;

    sources.push({
      fileName,
      title,
      modulePrefix: group.prefix,
    });
  }

  return sources;
}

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

    if (fileInfo.size === 0 || fileInfo.size > MAX_FILE_SIZE) {
      throw new Error(
        `${source.fileName} must be non-empty and no larger than 5 MB.`,
      );
    }

    const fileBuffer = await readFile(originalPath);

    if (
      fileBuffer.length < 5 ||
      fileBuffer.subarray(0, 5).toString('ascii') !== '%PDF-'
    ) {
      throw new Error(
        `${source.fileName} is not a valid PDF: missing PDF signature.`,
      );
    }
  }

  console.log(
    `Validated all ${sources.length} source PDFs (existence, size and PDF signatures).`,
  );
}

function createStorageKey(
  trainingModuleId: string,
  sectionId: string,
  checksum: string,
): string {
  return `emonc/curriculum/${trainingModuleId}/sections/${sectionId}/${checksum}.pdf`;
}

async function seedModuleRecords(
  manager: EntityManager,
  sources: PdfSource[],
): Promise<number> {
  const moduleRepository = manager.getRepository(TrainingModule);
  const sectionRepository = manager.getRepository(ModuleSection);

  let totalSections = 0;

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

    if (trainingModule.status === TrainingModuleStatus.PUBLISHED) {
      const publishedSections = await sectionRepository.find({
        where: { trainingModuleId: trainingModule.id },
        order: { displayOrder: 'ASC' },
      });

      if (publishedSections.length !== moduleSources.length) {
        throw new Error(
          `Published module "${group.title}" has ${publishedSections.length} sections; expected ${moduleSources.length}. Refusing to modify it.`,
        );
      }

      for (const [index, section] of publishedSections.entries()) {
        if (
          section.displayOrder !== index + 1 ||
          section.title !== moduleSources[index].title
        ) {
          throw new Error(
            `Published module "${group.title}" has a curriculum structure mismatch at section ${index + 1}. Refusing to modify it.`,
          );
        }
      }

      totalSections += publishedSections.length;
      console.log(
        `  Published module validated; ${publishedSections.length} sections left unchanged.`,
      );
      continue;
    }

    for (const [sectionIndex, source] of moduleSources.entries()) {
      const displayOrder = sectionIndex + 1;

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

      await sectionRepository.save(section);
      totalSections++;

      console.log(`  Prepared ${displayOrder}. ${source.title}`);
    }
  }

  return totalSections;
}

async function uploadSectionPdfs(
  manager: EntityManager,
  storage: FileStorageService,
  sources: PdfSource[],
): Promise<{ uploaded: number; skipped: number; replaced: number }> {
  const moduleRepository = manager.getRepository(TrainingModule);
  const sectionRepository = manager.getRepository(ModuleSection);

  let uploaded = 0;
  let skipped = 0;
  let replaced = 0;

  for (const group of MODULE_GROUPS) {
    const trainingModule = await moduleRepository.findOne({
      where: { title: group.title },
    });

    if (!trainingModule) {
      throw new Error(`Training module not found: ${group.title}`);
    }

    const moduleSources = sources.filter(
      (source) => source.modulePrefix === group.prefix,
    );

    console.log(`\nUploading PDFs for ${group.title}`);

    for (const [sectionIndex, source] of moduleSources.entries()) {
      const displayOrder = sectionIndex + 1;

      const section = await sectionRepository.findOne({
        where: {
          trainingModuleId: trainingModule.id,
          displayOrder,
        },
      });

      if (!section) {
        throw new Error(
          `Section ${displayOrder} not found in module ${group.title}`,
        );
      }

      const originalPath = join(PDF_DIRECTORY, source.fileName);
      const body = await readFile(originalPath);

      if (
        body.length === 0 ||
        body.length > MAX_FILE_SIZE ||
        body.subarray(0, 5).toString('ascii') !== '%PDF-'
      ) {
        throw new Error(`Invalid PDF source: ${source.fileName}`);
      }

      const checksum = createHash('sha256')
        .update(body)
        .digest('hex');

      const storageKey = createStorageKey(
        trainingModule.id,
        section.id,
        checksum,
      );

      const previousStorageKey = section.storageKey;

      if (trainingModule.status === TrainingModuleStatus.PUBLISHED) {
        if (
          section.title !== source.title ||
          previousStorageKey !== storageKey ||
          !(await storage.exists(storageKey))
        ) {
          throw new Error(
            `Published module "${group.title}" section "${source.title}" does not have its expected curriculum PDF in storage. Refusing to upload or replace it.`,
          );
        }

        skipped++;
        console.log(
          `  Verified published PDF: ${source.fileName}`,
        );
        continue;
      }

      if (
        previousStorageKey === storageKey &&
        await storage.exists(storageKey)
      ) {
        section.title = source.title;
        section.fileName = source.fileName;
        section.mimeType = 'application/pdf';
        section.fileSize = body.length;

        await sectionRepository.save(section);

        skipped++;
        console.log(`  Skipped (already stored): ${source.fileName}`);
        continue;
      }

      await storage.upload({
        key: storageKey,
        body,
        contentType: 'application/pdf',
        contentLength: body.length,
        metadata: {
          sha256: checksum,
          source: 'emonc-curriculum-seed',
          filename: source.fileName,
        },
      });

      section.storageKey = storageKey;
      section.fileName = source.fileName;
      section.mimeType = 'application/pdf';
      section.fileSize = body.length;
      section.title = source.title;

      try {
        await sectionRepository.save(section);
      } catch (error) {
        if (storageKey !== previousStorageKey) {
          try {
            await storage.delete(storageKey);
          } catch (cleanupError) {
            console.error(
              `Failed to clean up unreferenced object ${storageKey}:`,
              cleanupError,
            );
          }
        } else {
          console.error(
            `Database save failed while restoring the previously referenced object: ${storageKey}. The object was retained to avoid breaking the existing reference.`,
          );
        }

        throw error;
      }

      uploaded++;

      if (previousStorageKey) {
        replaced++;

        try {
          await storage.delete(previousStorageKey);
        } catch (error) {
          console.error(
            `Warning: new PDF saved, but previous object could not be deleted: ${previousStorageKey}`,
            error,
          );
        }
      }

      console.log(`  Stored: ${source.fileName}`);
    }
  }

  return { uploaded, skipped, replaced };
}

async function seedEmoncModules(): Promise<void> {
  let appContext: Awaited<
    ReturnType<typeof NestFactory.createApplicationContext>
  > | undefined;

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

    const expectedSectionCounts: Record<string, number> = {
      '01-': 10,
      '02-': 4,
      '03-': 4,
      '04-': 8,
      '05-': 4,
      '06-': 10,
      '07-': 3,
      '08-': 4,
      '09-': 2,
      '10-': 3,
      '11-': 7,
      '12-': 6,
      '13-': 8,
    };

    const duplicateFileNames = sources
      .map((source) => source.fileName)
      .filter(
        (fileName, index, fileNames) =>
          fileNames.indexOf(fileName) !== index,
      );

    if (duplicateFileNames.length > 0) {
      throw new Error(
        `Duplicate PDF records found: ${[...new Set(duplicateFileNames)].join(', ')}`,
      );
    }

    for (const group of MODULE_GROUPS) {
      const actualCount = sources.filter(
        (source) => source.modulePrefix === group.prefix,
      ).length;

      const expectedCount = expectedSectionCounts[group.prefix];

      if (actualCount !== expectedCount) {
        throw new Error(
          `Module "${group.title}" (${group.prefix}) has ${actualCount} PDFs; expected ${expectedCount}.`,
        );
      }
    }

    console.log(
      `Verified ${sources.length} unique PDF records across all ${MODULE_GROUPS.length} modules.`,
    );

    await validatePdfFiles(sources);

    appContext = await NestFactory.createApplicationContext(
      CurriculumSeedModule,
      { logger: ['error', 'warn', 'log'] },
    );

    const storage = appContext.get(FileStorageService);

    await dataSource.initialize();

    const totalSections = await dataSource.transaction((manager) =>
      seedModuleRecords(manager, sources),
    );

    const result = await uploadSectionPdfs(
      dataSource.manager,
      storage,
      sources,
    );

    console.log('\nEmONC curriculum seeding completed successfully.');
    console.log(`Modules: ${MODULE_GROUPS.length}`);
    console.log(`Sections prepared: ${totalSections}`);
    console.log(`PDFs uploaded: ${result.uploaded}`);
    console.log(`PDFs already stored: ${result.skipped}`);
    console.log(`Previous objects replaced: ${result.replaced}`);
    console.log('Supplementary LearningMaterial records were not modified.');
  } catch (error: unknown) {
    console.error('\nEmONC curriculum seeding failed:', error);
    process.exitCode = 1;
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }

    if (appContext) {
      await appContext.close();
    }
  }
}

void seedEmoncModules();
