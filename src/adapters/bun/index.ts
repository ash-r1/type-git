import type { RuntimeAdapters } from '../../core/adapters.js';
import type { GitContext } from '../../core/context.js';
import type { Git } from '../../core/git.js';
import { type CreateGitOptions, createGit, createGitSync } from '../../impl/git-impl.js';
import { GitClient } from '../../internal/client.js';
import type { CliRunnerOptions } from '../../runner/cli-runner.js';
import { BunExecAdapter } from './exec.js';
import { BunFsAdapter } from './fs.js';

export { BunExecAdapter } from './exec.js';
export { BunFsAdapter } from './fs.js';

/**
 * Create Bun runtime adapters
 */
export function createBunAdapters(): RuntimeAdapters {
  return {
    exec: new BunExecAdapter(),
    fs: new BunFsAdapter(),
  };
}

/** The Bun runtime, for `{ runtime: bun, ... }`. */
export const bun: RuntimeAdapters = /* @__PURE__ */ createBunAdapters();

/** Options for {@link createContext}: the shared Git settings. */
export type BunContextOptions = CliRunnerOptions;

/**
 * Build a {@link GitContext} that runs Git through Bun.
 *
 * Only assembles the value: nothing is spawned and nothing is checked (call `checkVersion(ctx)`
 * for that).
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
  return { ...options, runtime: bun };
}

export type TypeGitOptions = Omit<CreateGitOptions, 'adapters'>;

/** Git client preconfigured for Bun. */
export class TypeGit extends GitClient {
  public static async create(options?: TypeGitOptions): Promise<TypeGit> {
    return new TypeGit(await createGit({ ...options, adapters: createBunAdapters() }));
  }

  /** @deprecated Use TypeGit.create() to check Git compatibility. */
  public constructor(constructorOptions?: TypeGitOptions);
  /** @internal */
  public constructor(git: Git);
  public constructor(optionsOrGit?: TypeGitOptions | Git) {
    super(
      optionsOrGit && 'open' in optionsOrGit
        ? optionsOrGit
        : createGitSync({ ...optionsOrGit, adapters: createBunAdapters() }),
    );
  }
}
