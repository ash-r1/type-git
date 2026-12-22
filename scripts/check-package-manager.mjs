#!/usr/bin/env node
// Runs first in `prepare`, so installing this repository with npm or Yarn stops with the reason
// instead of failing later inside the build. Only a development install runs `prepare`: installing
// the published package from a registry never does, so package consumers are unaffected.
//
// The toolchain is TypeScript 7, whose `typescript` package has no compiler API. `.pnpmfile.cjs`
// gives tsup, typedoc and Astro the TypeScript 6 API package instead; pnpm runs that hook and Bun
// keeps its result by migrating pnpm-lock.yaml, but npm and Yarn ignore it, so their install leaves
// tsup with TypeScript 7 and the declaration build fails.

const userAgent = process.env.npm_config_user_agent ?? '';
const tool = userAgent.split('/', 1)[0];
// `npm publish` and `npm pack` also run `prepare`; only an install is refused, since the release
// publishes with pnpm and a tarball built elsewhere does not depend on this install.
const npmCommand = process.env.npm_command;
const npmInstall = npmCommand === undefined || npmCommand === 'install' || npmCommand === 'ci';
const refused = (tool === 'npm' && npmInstall) || tool === 'yarn';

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
