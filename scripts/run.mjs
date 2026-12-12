// Builds one of the scripts in this folder with Vite and runs it in Node.
//   node scripts/run.mjs bench [args]   runs scripts/bench/bench.ts
//   node scripts/run.mjs eval [args]    runs scripts/eval/eval.ts
//   node scripts/run.mjs fit [args]     runs scripts/fit/fit.ts
//
// Each script exports `main(args, host)`.

import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

const [name, ...args] = process.argv.slice(2);
const entry = name ? join(here, name, `${name}.ts`) : '';
if (!name || !existsSync(entry)) {
  console.error('Usage: node scripts/run.mjs <bench|eval|fit> [arguments]');
  process.exit(1);
}
// One folder per run, so several runs can go at once. It is removed when the run ends.
const outDir = join(root, 'node_modules/.cache/hexlands-scripts', `${name}-${process.pid}`);

const built = await build({
  root,
  configFile: false,
  logLevel: 'warn',
  build: {
    ssr: true,
    outDir,
    emptyOutDir: true,
    minify: false,
    rolldownOptions: { input: { [name]: entry } },
  },
});

const chunks = (Array.isArray(built) ? built : [built]).flatMap((b) => b.output);
const chunk = chunks.find((c) => c.type === 'chunk' && c.isEntry && c.name === name);
if (!chunk) throw new Error(`The build produced no "${name}" entry`);
const { main } = await import(pathToFileURL(join(outDir, chunk.fileName)).href);

try {
  await main(args, {
    node: process.version,
    readNumbers: (path) => {
      const raw = readFileSync(path);
      return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
    },
    writeNumbers: (path, numbers) => writeFileSync(path, Buffer.from(numbers.buffer, numbers.byteOffset, numbers.byteLength)),
  });
} catch (e) {
  if (e?.name !== 'UsageError') throw e;
  console.error(e.message);
  process.exitCode = 1;
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
