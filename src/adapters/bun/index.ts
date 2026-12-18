import type { RuntimeAdapters } from '../../core/adapters.js';
import type { GitContext } from '../../core/context.js';
import type { CliRunnerOptions } from '../../runner/cli-runner.js';
import { currentBunRuntime, SocketCredentialBridge } from '../credential-bridge.js';
import { BunExecAdapter, type BunExecAdapterOptions } from './exec.js';
import { BunFsAdapter } from './fs.js';

export {
  type CredentialHelperRuntime,
  currentBunRuntime,
  SocketCredentialBridge,
} from '../credential-bridge.js';
export { BunExecAdapter, type BunExecAdapterOptions } from './exec.js';
export { BunFsAdapter } from './fs.js';

/** Options for {@link createBunAdapters}. */
export type BunAdaptersOptions = BunExecAdapterOptions;

/**
 * Create Bun runtime adapters
 */
export function createBunAdapters(options?: BunAdaptersOptions): RuntimeAdapters {
  return {
    exec: new BunExecAdapter(options),
    fs: new BunFsAdapter(),
    credential: new SocketCredentialBridge(currentBunRuntime()),
  };
}

/** The Bun runtime with default adapter options, for `{ runtime: bun, ... }`. */
export const bun: RuntimeAdapters = /* @__PURE__ */ createBunAdapters();

/** Options for {@link createContext}: the shared Git settings plus Bun adapter options. */
export type BunContextOptions = CliRunnerOptions & BunAdaptersOptions;

/**
 * Build a {@link GitContext} that runs Git through Bun.
 *
 * Only assembles the value: nothing is spawned and nothing is checked (call `checkVersion(ctx)`
 * for that). Bun adapter options such as `windowsHide` go to the process adapter; everything
 * else is a Git setting.
 *
 * @example
 * ```typescript
 * import * as git from 'type-git';
 * import { createContext } from 'type-git/bun';
 *
 * const ctx = createContext({ env: { GIT_TERMINAL_PROMPT: '0' } });
 * const repo = await git.openRepo(ctx, '/path/to/repo');
 * ```
 */
export function createContext(options?: BunContextOptions): GitContext {
  const { windowsHide, ...settings } = options ?? {};
  return {
    ...settings,
    runtime: windowsHide === undefined ? bun : createBunAdapters({ windowsHide }),
  };
}
