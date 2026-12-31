import type { ExecutionContext } from '../core/types.js';
import type { CliRunner } from '../runner/cli-runner.js';

/**
 * Leading `git -c` option for `merge --continue`, `rebase --continue`, `cherry-pick --continue`
 * and `revert --continue`.
 *
 * All of them commit through an editor for the prepared message, and a library call has no
 * terminal for one. `core.editor=:` makes Git skip the editor and commit the message as prepared, as when
 * it is saved unchanged. Only a `GIT_EDITOR` passed in the environment still runs;
 * `core.editor`, `VISUAL` and `EDITOR` are not used.
 */
export const CONTINUE_WITHOUT_EDITOR: readonly string[] = ['-c', 'core.editor=:'];

/**
 * Leading `git -c` options for `merge --continue`.
 *
 * With `commit.cleanup` set to `whitespace` or `verbatim`, Git keeps the comment lines of the
 * prepared message (its template and the list of conflicts), which the user was expected to
 * remove in the editor. For those modes the commit is made with `strip`. Other modes are left
 * as configured. Not used for `rebase --continue`, where the option would apply to every later
 * pick of the rebase as well.
 */
export async function mergeContinueOptions(
  runner: CliRunner,
  context: ExecutionContext,
  signal?: AbortSignal,
): Promise<string[]> {
  const result = await runner.run(context, ['config', '--get', 'commit.cleanup'], { signal });
  const mode = result.exitCode === 0 ? result.stdout.trim().toLowerCase() : '';
  return mode === 'whitespace' || mode === 'verbatim'
    ? [...CONTINUE_WITHOUT_EDITOR, '-c', 'commit.cleanup=strip']
    : [...CONTINUE_WITHOUT_EDITOR];
}
