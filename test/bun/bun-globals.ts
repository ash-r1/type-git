/**
 * The Bun adapters declare the part of Bun's global API they use instead of loading `@types/bun`
 * into the type check of every source. Checked with `pnpm typecheck:bun` (tsconfig.bun-tests.json
 * loads `@types/bun`): calls that match those local declarations must type-check against Bun's
 * own declarations and return what the local declarations promise. Never called.
 */

import type { BunExecGlobal } from '../../src/adapters/bun/exec.js';
import type { BunFsGlobal } from '../../src/adapters/bun/fs.js';

type Exec = BunExecGlobal;
type Fs = BunFsGlobal;

export function checkBunGlobals(
  spawnArgs: Parameters<Exec['spawn']>,
  path: string,
  data: string,
  ms: number,
): void {
  const env: Exec['env'] = Bun.env;
  const proc: ReturnType<Exec['spawn']> = Bun.spawn(...spawnArgs);
  const file: ReturnType<Fs['file']> = Bun.file(path);
  const written: ReturnType<Fs['write']> = Bun.write(path, data);
  const slept: ReturnType<Fs['sleep']> = Bun.sleep(ms);
  void [env, proc, file, written, slept];
}
