/**
 * type-git/strict - grammar-checked `command()` for repositories and contexts.
 *
 * The main `type-git` entry point ships `raw()`, the command functions, parsers, and the
 * runtime checks against argument injection. This entry point adds `command()`, which checks
 * typed argv against Git's option grammar both at compile time and at run time (including
 * native parser probes) before executing it. Its catalogue and types are loaded only when
 * imported.
 *
 * Some rules are checked at run time only, because they depend on the order of the arguments,
 * which the types do not track: a `--exclude-hidden` given again before `--all` or `--glob`
 * consumes it, or followed by `--branches`, `--tags` or `--remotes`, is refused when
 * `command()` runs, not when it compiles. Git refuses these only after it has read a
 * configuration entry, as it does in any repository `git init` or `git clone` made, so
 * `command()` also refuses them where no configuration entry exists at all.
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
 */

import type { GitCommandFunction, GitCommandName, GitCommandTarget } from '../commands/types.js';
import type { GitOutputMode, RawResult } from '../core/types.js';
import { contextRunner, isGitContext, repoStateOf } from '../internal/repo-state.js';
import type { CommandRunOptions } from '../runner/cli-runner.js';
import { strictCommandRunner } from './command-runner.js';

export type {
  CheckedCommandArguments,
  GitCommandArgument,
  GitCommandExecOpts,
  GitCommandFunction,
  GitCommandName,
  GitCommandTarget,
  RefusedCommandArguments,
} from '../commands/types.js';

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
  const { runner, context } = repoStateOf(target, 'repositoryOrContext');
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
