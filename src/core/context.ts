import type { CliRunnerOptions } from '../runner/cli-runner.js';
import type { RuntimeAdapters } from './adapters.js';

/**
 * Where and how type-git runs Git: the runtime that spawns processes and touches the file
 * system, plus the settings every command shares (Git binary, environment, credentials, audit
 * hooks, and so on).
 *
 * A context is a plain value: build it with `createContext()` from `type-git/node`,
 * `type-git/bun` or `type-git/deno`, or write the object yourself. Nothing is cached in it and
 * nothing runs when it is created, so it is safe to share, copy and compare.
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
export type GitContext = Readonly<CliRunnerOptions> & {
  /** Process and file-system adapters of the runtime (`node`, `bun`, `deno`, or your own). */
  readonly runtime: RuntimeAdapters;
};
