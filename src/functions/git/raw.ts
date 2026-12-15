import type { GitContext } from '../../core/context.js';
import type { RawExecOpts, RawResult } from '../../core/types.js';
import { splitRawOpts } from '../../internal/raw-opts.js';
import { contextRunner } from '../../internal/repo-state.js';

/**
 * Execute a raw git command (repository-agnostic)
 *
 * Wraps: `git <argv...>`
 *
 * `argv` is passed to Git unchanged and is not checked, so build it only from trusted values.
 * A word from untrusted input can become an option such as `--upload-pack=<command>`.
 * Send untrusted data through `opts.stdin`, or use the high-level API or strict `command()`,
 * which refuse operands that Git would parse as options. `stdin` is only safe for commands that
 * read it as data (such as `hash-object --stdin`); commands that read it as instructions (such
 * as `fast-import` or `update-ref --stdin`) must not receive untrusted input.
 *
 * A non-zero exit is returned in `exitCode`, not thrown, unless `opts.throwOnNonZero` is
 * `true`; then it throws the same {@link GitError} a typed operation would.
 */
export async function rawInContext(
  ctx: GitContext,
  argv: string[],
  opts?: RawExecOpts,
): Promise<RawResult> {
  const runner = contextRunner(ctx);
  const { throwOnNonZero, runOpts } = splitRawOpts(opts);
  return throwOnNonZero
    ? await runner.runOrThrow({ type: 'global' }, argv, runOpts)
    : await runner.run({ type: 'global' }, argv, runOpts);
}
