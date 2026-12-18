import type { RuntimeAdapters } from '../../core/adapters.js';
import type { GitContext } from '../../core/context.js';
import type { CliRunnerOptions } from '../../runner/cli-runner.js';
import { currentDenoRuntime, SocketCredentialBridge } from '../credential-bridge.js';
import { DenoExecAdapter } from './exec.js';
import { DenoFsAdapter } from './fs.js';

export {
  type CredentialHelperRuntime,
  currentDenoRuntime,
  SocketCredentialBridge,
} from '../credential-bridge.js';
export { DenoExecAdapter } from './exec.js';
export { DenoFsAdapter } from './fs.js';

/**
 * Create Deno runtime adapters
 */
export function createDenoAdapters(): RuntimeAdapters {
  return {
    exec: new DenoExecAdapter(),
    fs: new DenoFsAdapter(),
    credential: new SocketCredentialBridge(currentDenoRuntime()),
  };
}

/** The Deno runtime, for `{ runtime: deno, ... }`. */
export const deno: RuntimeAdapters = /* @__PURE__ */ createDenoAdapters();

/** Options for {@link createContext}: the shared Git settings. */
export type DenoContextOptions = CliRunnerOptions;

/**
 * Build a {@link GitContext} that runs Git through Deno.
 *
 * Only assembles the value: nothing is spawned and nothing is checked (call `checkVersion(ctx)`
 * for that).
 *
 * @example
 * ```typescript
 * import * as git from 'type-git';
 * import { createContext } from 'type-git/deno';
 *
 * const ctx = createContext({ env: { GIT_TERMINAL_PROMPT: '0' } });
 * const repo = await git.openRepo(ctx, '/path/to/repo');
 * ```
 */
export function createContext(options?: DenoContextOptions): GitContext {
  return { ...options, runtime: deno };
}
