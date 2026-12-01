import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const REPO_DIR = fileURLToPath(new URL('.', import.meta.url));
const DEFAULT_OUTPUT_DIR = '/output';

const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function sortByCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function copyDirectoryClean(srcDir: string, dstDir: string): void {
  mkdirSync(dstDir, { recursive: true });
  const entries = readdirSync(srcDir, { withFileTypes: true }).sort((a, b) =>
    sortByCodeUnit(a.name, b.name),
  );
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const srcPath = join(srcDir, entry.name);
    const dstPath = join(dstDir, entry.name);
    const stat = lstatSync(srcPath);
    if (stat.isDirectory()) {
      copyDirectoryClean(srcPath, dstPath);
    } else if (stat.isFile()) {
      copyFileSync(srcPath, dstPath);
    } else {
      throw new Error(`Unsupported non-regular file in submission tree: ${srcPath}`);
    }
  }
}

function resolveOutputDir(): string {
  const configured = process.env.MAKEFUN_OUTPUT_DIR;
  return configured && configured.trim().length > 0
    ? configured.trim()
    : DEFAULT_OUTPUT_DIR;
}

function stageSubmission(): void {
  const outputDir = resolveOutputDir();
  const gameSrc = join(REPO_DIR, 'game');
  const gameDst = join(outputDir, 'game');
  const shotsSrc = join(REPO_DIR, 'screenshots');
  const shotsDst = join(outputDir, 'screenshots');

  mkdirSync(outputDir, { recursive: true });
  rmSync(gameDst, { recursive: true, force: true });
  rmSync(shotsDst, { recursive: true, force: true });

  copyDirectoryClean(gameSrc, gameDst);
  if (existsSync(shotsSrc)) {
    copyDirectoryClean(shotsSrc, shotsDst);
  } else {
    mkdirSync(shotsDst, { recursive: true });
  }

  try {
    const dossierBytes = buildDossier(outputDir, GATE_CAPS);
    writeFileSync(join(outputDir, 'dossier.json'), dossierBytes);
  } catch (err) {
    if (err instanceof DossierError) {
      const limitLabel = err.limit ? ` [limit: ${err.limit}]` : '';
      console.error(`Dossier validation failed${limitLabel}: ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

stageSubmission();
