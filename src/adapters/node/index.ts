import type { RuntimeAdapters } from '../../core/adapters.js';
import type { GitContext } from '../../core/context.js';
import type { CliRunnerOptions } from '../../runner/cli-runner.js';
import { currentNodeRuntime, SocketCredentialBridge } from '../credential-bridge.js';
import { NodeExecAdapter, type NodeExecAdapterOptions } from './exec.js';
import { NodeFsAdapter } from './fs.js';

export {
  type CredentialHelperRuntime,
  currentNodeRuntime,
  SocketCredentialBridge,
} from '../credential-bridge.js';
export { NodeExecAdapter, type NodeExecAdapterOptions } from './exec.js';
export { NodeFsAdapter } from './fs.js';

/** Options for {@link createNodeAdapters}. */
export type NodeAdaptersOptions = NodeExecAdapterOptions;

/**
 * Create Node.js runtime adapters
 */
export function createNodeAdapters(options?: NodeAdaptersOptions): RuntimeAdapters {
  return {
    exec: new NodeExecAdapter(options),
    fs: new NodeFsAdapter(),
    credential: new SocketCredentialBridge(currentNodeRuntime()),
  };
}

/** The Node.js runtime with default adapter options, for `{ runtime: node, ... }`. */
export const node: RuntimeAdapters = /* @__PURE__ */ createNodeAdapters();

/** Options for {@link createContext}: the shared Git settings plus Node adapter options. */
export type NodeContextOptions = CliRunnerOptions & NodeAdaptersOptions;

/**
 * Build a {@link GitContext} that runs Git through Node.js.
 *
 * Only assembles the value: nothing is spawned and nothing is checked (call `checkVersion(ctx)`
 * for that). Node adapter options such as `windowsHide` go to the process adapter; everything
 * else is a Git setting.
 *
 * @example
 * ```typescript
 * import * as git from 'type-git';
 * import { createContext } from 'type-git/node';
 *
 * const ctx = createContext({ env: { GIT_TERMINAL_PROMPT: '0' } });
 * const repo = await git.openRepo(ctx, '/path/to/repo');
 * ```
 */
export function createContext(options?: NodeContextOptions): GitContext {
  const { windowsHide, ...settings } = options ?? {};
  return {
    ...settings,
    runtime: windowsHide === undefined ? node : createNodeAdapters({ windowsHide }),
  };
}
