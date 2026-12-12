// Keep the mock on the exact browser-safe catalog and scoring engine used by the backend.
// Run with --check to verify the mirror without writing anything.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { format, resolveConfig } from 'prettier';

const root = resolve(import.meta.dirname, '..');
const backend = resolve(root, process.env.WOLFARI_BACKEND_DIR ?? '../Wolfari-backend');
const source = resolve(backend, 'apps/trip-workspace-service/src/dresscode');
const destination = resolve(root, 'src/features/dresscode/generated');
const prettierConfig = await resolveConfig(resolve(root, 'package.json'));
const files = [
  'concept-catalog-data.ts',
  'concept-ranking.ts',
  'concept-ranking-data.ts',
  'concept-recommendation.ts',
  'outfit-assets.ts',
  'dresscode-v13-data.ts',
  'dresscode-v13-ids.ts',
  'dresscode-v13-types.ts',
  'dresscode-v13-catalog.ts',
  'dresscode-v13-images.ts',
  'dresscode-v13-image-supplements.ts',
  'dresscode-v13-destinations.ts',
  'dresscode-v13-policy.ts',
  'dresscode-v13-recommendation.ts',
];
const check = process.argv.includes('--check');
if (process.argv.slice(2).some((arg) => arg !== '--check'))
  throw new Error('Usage: node scripts/sync-dresscode-concepts.mjs [--check]');

if (!check) await mkdir(destination, { recursive: true });
for (const file of files) {
  const code = (await readFile(resolve(source, file), 'utf8')).replace(/\r\n/g, '\n');
  const sha = createHash('sha256').update(code).digest('hex');
  const target = resolve(destination, file);
  const expected = await format(
    `// Generated from Wolfari-backend/apps/trip-workspace-service/src/dresscode/${file}.\n` +
      `// Normalized source SHA-256: ${sha}. Do not edit; run node scripts/sync-dresscode-concepts.mjs.\n` +
      code,
    { ...prettierConfig, filepath: target },
  );
  if (check) {
    const actual = (await readFile(target, 'utf8')).replace(/\r\n/g, '\n');
    if (actual !== expected) throw new Error(`DRESSCODE_CONCEPT_MIRROR_DRIFT: ${file}`);
  } else {
    await writeFile(target, expected);
  }
}
console.log(
  `${check ? 'Verified' : 'Synchronized'} ${files.length} Dresscode catalog/engine modules.`,
);
