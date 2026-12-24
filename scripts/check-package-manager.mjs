#!/usr/bin/env node
// Runs first in `prepare`, so installing this repository with npm or Yarn 1 stops with the reason
// instead of failing later inside the build. Installing the published package from a registry
// never runs `prepare`, so package consumers are unaffected. (Yarn 2+ does not run the root
// `prepare`; Corepack refuses it through `packageManager` instead.)
//
// The toolchain is TypeScript 7, whose `typescript` package has no compiler API. `.pnpmfile.cjs`
// gives tsup, typedoc and Astro the TypeScript 6 API package instead; pnpm runs that hook and Bun
// keeps its result by migrating pnpm-lock.yaml, but npm and Yarn ignore it, so their install leaves
// tsup with TypeScript 7 and the declaration build fails.

import { realpathSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const userAgent = process.env.npm_config_user_agent ?? '';
const tool = userAgent.split('/', 1)[0];
// Only an install started in this repository is refused. npm also runs `prepare` for a checkout
// linked into another project (`npm install ../type-git`), where INIT_CWD is that project: a
// checkout already installed with pnpm builds fine there. `npm publish` and `npm pack` run
// `prepare` too; the release publishes with pnpm, so they are left alone.
// A start in a subdirectory counts too (npm walks up to this package.json), and both paths are
// compared after resolving symlinks.
const real = (path) => {
  try {
    return realpathSync.native(path);
  } catch {
    return resolve(path);
  }
};
const initCwd = process.env.INIT_CWD;
const fromRoot = initCwd === undefined ? '' : relative(real(repoRoot), real(initCwd));
const outside = /^\.\.(?:[\\/]|$)/.test(fromRoot) || resolve(fromRoot) === fromRoot;
const startedHere = fromRoot === '' || !outside;
const npmCommand = process.env.npm_command ?? 'install';
const npmInstall = /^(install|ci|install-test|install-ci-test|update)$/.test(npmCommand);
const refused = startedHere && ((tool === 'npm' && npmInstall) || tool === 'yarn');

if (refused) {
  console.error(
    [
      `type-git: this repository installs with pnpm (or Bun), not ${tool}.`,
      '  Its build loads the TypeScript compiler API through .pnpmfile.cjs, which only pnpm runs.',
      '  Remove node_modules and run `pnpm install` (or `bun install`).',
    ].join('\n'),
  );
  process.exit(1);
}
