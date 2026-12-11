import type { RawExecOpts, RawResult } from '../../core/types.js';
import { splitRawOpts } from '../../impl/raw-opts.js';
import { type GitHandle, gitStateOf } from '../../internal/repo-state.js';

/** Execute a raw Git command without typed argument validation. */
export async function raw(git: GitHandle, argv: string[], opts?: RawExecOpts): Promise<RawResult> {
  const { runner } = gitStateOf(git);
  const { throwOnNonZero, runOpts } = splitRawOpts(opts);
  return throwOnNonZero
    ? await runner.runOrThrow({ type: 'global' }, argv, runOpts)
    : await runner.run({ type: 'global' }, argv, runOpts);
}
