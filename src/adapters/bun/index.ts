import type { RuntimeAdapters } from '../../core/adapters.js';
import type { Git } from '../../core/git.js';
import { type CreateGitOptions, createGit, createGitSync } from '../../impl/git-impl.js';
import { GitClient } from '../../internal/client.js';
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

export type TypeGitOptions = Omit<CreateGitOptions, 'adapters'> & BunAdaptersOptions;

/**
 * Separate Bun adapter options from `createGit` options so `windowsHide` reaches the
 * execution adapter and is not forwarded to `createGit`.
 */
function splitOptions(options: TypeGitOptions | undefined): CreateGitOptions {
  const { windowsHide, ...gitOptions } = options ?? {};
  return {
    ...gitOptions,
    adapters: createBunAdapters(windowsHide === undefined ? undefined : { windowsHide }),
  };
}

/** Git client preconfigured for Bun. */
export class TypeGit extends GitClient {
  public static async create(options?: TypeGitOptions): Promise<TypeGit> {
    return new TypeGit(await createGit(splitOptions(options)));
  }

  /** @deprecated Use TypeGit.create() to check Git compatibility. */
  public constructor(constructorOptions?: TypeGitOptions);
  /** @internal */
  public constructor(git: Git);
  public constructor(optionsOrGit?: TypeGitOptions | Git) {
    super(
      optionsOrGit && 'open' in optionsOrGit
        ? optionsOrGit
        : createGitSync(splitOptions(optionsOrGit)),
    );
  }
}
