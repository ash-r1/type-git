/**
 * type-git/strict - grammar-checked `command()` for repositories, contexts and the classes.
 *
 * The main `type-git` entry point ships `raw()`, the high-level API, parsers, and the runtime
 * checks against argument injection. This entry point adds `command()`, which checks typed
 * argv against Git's option grammar both at compile time and at run time (including native
 * parser probes) before executing it. Its catalogue and types are loaded only when imported.
 *
 * @example
 * ```typescript
 * import * as git from 'type-git';
 * import { createContext } from 'type-git/node';
 * import { command } from 'type-git/strict';
 *
 * const repo = await git.openRepo(createContext(), '/path/to/repo');
 * await command(repo, 'log', [['--oneline'], ['-n', '5']]);
 * ```
 *
 * `strict()` still adds the same check as a `command()` method to a client or repository of
 * the classes.
 */

import type {
  GitCommandClient,
  GitCommandFunction,
  GitCommandName,
  GitCommandTarget,
} from '../commands/types.js';
import type { Git } from '../core/git.js';
import type { BareRepo, WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, type GitOutputMode, type RawResult } from '../core/types.js';
import { commandHostOf } from '../internal/command-host.js';
import { contextRunner, isGitContext, repoStateOf } from '../internal/repo-state.js';
import type { CommandRunOptions } from '../runner/cli-runner.js';
import { strictCommandRunner } from './command-runner.js';

export type {
  CheckedCommandArguments,
  GitCommandArgument,
  GitCommandClient,
  GitCommandExecOpts,
  GitCommandFunction,
  GitCommandName,
  GitCommandTarget,
} from '../commands/types.js';

/** A Git client, worktree repository, or bare repository extended with `command()`. */
export type Strict<T extends Git | WorktreeRepo | BareRepo> = T & GitCommandClient;
/** Repository-agnostic client with grammar-checked `command()`. */
export type StrictGit = Strict<Git>;
/** Worktree repository with grammar-checked `command()`. */
export type StrictWorktreeRepo = Strict<WorktreeRepo>;
/** Bare repository with grammar-checked `command()`. */
export type StrictBareRepo = Strict<BareRepo>;

/**
 * Add grammar-checked `command()` to a Git client or repository.
 *
 * Returns a view of `target` with every original member plus `command()`; state changes made
 * through the view reach `target`. Accepts objects created by type-git (`createGit`,
 * `TypeGit`, `open`, `openBare`, `init`, `clone`, and so on) and throws `GitArgumentError`
 * for anything else.
 */
export function strict<T extends Git | WorktreeRepo | BareRepo>(target: T): Strict<T> {
  const host = commandHostOf(target);
  if (host === undefined) {
    throw new GitArgumentError('strict() expects a Git client or repository created by type-git');
  }
  // Async so that any failure surfaces as a rejected promise, as the former method did.
  const command = async (
    name: GitCommandName,
    args: readonly unknown[],
    opts?: CommandRunOptions & { stdout?: GitOutputMode; throwOnNonZero?: boolean },
  ): Promise<RawResult<string | Uint8Array>> => {
    const current = commandHostOf(target) ?? host;
    return await strictCommandRunner(current.runner).runCommand(
      current.context,
      name,
      args,
      current.inRepository,
      opts,
    );
  };
  return new Proxy(target, {
    get(object, property, receiver): unknown {
      if (property === 'command') {
        return command;
      }
      return Reflect.get(object, property, receiver);
    },
    has(object, property): boolean {
      return property === 'command' || Reflect.has(object, property);
    },
  }) as Strict<T>;
}

async function runCommand(
  target: GitCommandTarget,
  name: GitCommandName,
  args: readonly unknown[],
  opts?: CommandRunOptions & { stdout?: GitOutputMode; throwOnNonZero?: boolean },
): Promise<RawResult<string | Uint8Array>> {
  if (isGitContext(target)) {
    return await strictCommandRunner(contextRunner(target)).runCommand(
      { type: 'global' },
      name,
      args,
      undefined,
      opts,
    );
  }
  const { runner, context } = repoStateOf(target);
  return await strictCommandRunner(runner).runCommand(context, name, args, true, opts);
}

/**
 * Run a Git command whose argv is checked against Git's option grammar.
 *
 * `target` is a repository from `openRepo`, `clone`, `init`, ... (the command runs in it), or a
 * context (the command runs with no repository selected, as for `clone` or `ls-remote <url>`).
 * Throws `GitArgumentError` for any other value.
 */
export const command: GitCommandFunction = runCommand as GitCommandFunction;
