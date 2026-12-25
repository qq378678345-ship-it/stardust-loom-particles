// 用 esbuild（Vite 自带）把 scripts/build-golden.ts 打成临时 ESM 再执行，生成 inputs/particle-golden.json 与 targets.bin。
import { build } from 'esbuild';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '.tmp');
mkdirSync(outDir, { recursive: true });
const outfile = join(outDir, 'build-golden.mjs');
await build({
  entryPoints: [join(here, 'build-golden.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile,
  logLevel: 'warning',
});
await import(pathToFileURL(outfile).href);
rmSync(outDir, { recursive: true, force: true });
