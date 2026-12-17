import type { RuntimeAdapters } from '../../core/adapters.js';
import type { GitContext } from '../../core/context.js';
import type { Git } from '../../core/git.js';
import { type CreateGitOptions, createGit, createGitSync } from '../../impl/git-impl.js';
import { GitClient } from '../../internal/client.js';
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

export type TypeGitOptions = Omit<CreateGitOptions, 'adapters'> & NodeAdaptersOptions;

/**
 * Separate Node adapter options from `createGit` options so `windowsHide` reaches the
 * execution adapter and is not forwarded to `createGit`.
 */
function splitOptions(options: TypeGitOptions | undefined): CreateGitOptions {
  const { windowsHide, ...gitOptions } = options ?? {};
  return {
    ...gitOptions,
    adapters: createNodeAdapters(windowsHide === undefined ? undefined : { windowsHide }),
  };
}

/** Git client preconfigured for Node. */
export class TypeGit extends GitClient {
  /**
   * Create a client after checking the installed Git version. Node adapter options such as
   * `windowsHide` are passed to the execution adapter.
   */
  public static async create(options?: TypeGitOptions): Promise<TypeGit> {
    return new TypeGit(await createGit(splitOptions(options)));
  }

  /** @deprecated Use TypeGit.create() to check Git compatibility. */
  public constructor(constructorOptions?: TypeGitOptions);
  /** @internal */
  public constructor(git: Git);
  /** Wrap an existing Git instance, or create one from options without the version check. */
  public constructor(optionsOrGit?: TypeGitOptions | Git) {
    super(
      optionsOrGit && 'open' in optionsOrGit
        ? optionsOrGit
        : createGitSync(splitOptions(optionsOrGit)),
    );
  }
}
