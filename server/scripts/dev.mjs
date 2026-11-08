import { spawnSync } from 'node:child_process';

// Recompile with tsc on each restart: native type stripping loses DI metadata.
const build = spawnSync(
  process.execPath,
  ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.build.json'],
  { stdio: 'inherit' },
);
if (build.error || build.status !== 0) process.exit(build.status ?? 1);
await import('../dist/main.js');
