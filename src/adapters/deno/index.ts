import type { RuntimeAdapters } from '../../core/adapters.js';
import type { GitContext } from '../../core/context.js';
import type { Git } from '../../core/git.js';
import { type CreateGitOptions, createGit, createGitSync } from '../../impl/git-impl.js';
import { GitClient } from '../../internal/client.js';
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

export type TypeGitOptions = Omit<CreateGitOptions, 'adapters'>;

/** Git client preconfigured for Deno. */
export class TypeGit extends GitClient {
  public static async create(options?: TypeGitOptions): Promise<TypeGit> {
    return new TypeGit(await createGit({ ...options, adapters: createDenoAdapters() }));
  }

  /** @deprecated Use TypeGit.create() to check Git compatibility. */
  public constructor(constructorOptions?: TypeGitOptions);
  /** @internal */
  public constructor(git: Git);
  public constructor(optionsOrGit?: TypeGitOptions | Git) {
    super(
      optionsOrGit && 'open' in optionsOrGit
        ? optionsOrGit
        : createGitSync({ ...optionsOrGit, adapters: createDenoAdapters() }),
    );
  }
}
