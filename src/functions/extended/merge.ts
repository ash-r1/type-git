import { validateOptions } from '../../core/option-rules.js';
import type { MergeControlOpts, MergeOpts, MergeResult, WorktreeRepo } from '../../core/repo.js';
import { type ExecOpts, GitArgumentError, GitError } from '../../core/types.js';
import { mergeContinueOptions } from '../../internal/continue-editor.js';
import { EXEC_OPTION_KEYS, optionKeys, snapshotOptions } from '../../internal/options-snapshot.js';
import { repoStateOf } from '../../internal/repo-state.js';
import { parsePorcelainV2 } from '../../parsers/index.js';
import { merge } from '../merge.js';

/** The keys of merge()'s options, read once before mergeEx awaits. */
const MERGE_OPTION_KEYS = [
  ...optionKeys<MergeOpts>({
    message: true,
    abort: true,
    verbose: true,
    log: true,
    stat: true,
    quiet: true,
    squash: true,
    continue: true,
    quit: true,
    ff: true,
    noCommit: true,
    strategy: true,
    strategyOption: true,
    noVerify: true,
    noDiffstat: true,
    compactSummary: true,
    progress: true,
    cleanup: true,
    rerereAutoupdate: true,
    verifySignatures: true,
    allowUnrelatedHistories: true,
    gpgSign: true,
    autostash: true,
    overwriteIgnore: true,
    signoff: true,
    intoName: true,
    file: true,
  }),
  ...EXEC_OPTION_KEYS,
];

/**
 * Merge branches and read the outcome back
 *
 * Runs `git merge` through `merge()`, with `git rev-parse` before and after it for the new
 * HEAD and to tell a fast-forward, and on a failure `git status --porcelain=v2 -z` for the
 * conflicted paths. A merge that stops on conflicts resolves to `{ success: false, conflicts }`
 * instead of throwing; any other failure throws. Use `merge()` to run Git once.
 *
 * After a successful merge or `continue` it also runs `git diff --name-only --diff-filter=U -z`
 * (with `diff.relative=false`).
 * Git refuses to start a merge while the index holds unresolved entries, so an entry found
 * there came from re-applying an autostash (`autostash`, or `merge.autostash` in the config):
 * Git exits 0, keeps the stash and leaves the paths conflicted. Those paths are returned in
 * `autostashConflicts`; the merge itself is done, so there is nothing to continue or abort.
 * Resolve the paths, then drop the stash entry.
 *
 * Without a branch (`mergeEx(repo)` or `mergeEx(repo, opts)`), Git merges the current branch's
 * upstream, as `merge()` does, and `fastForward` compares the new HEAD with `@{upstream}`.
 *
 * `continue` reads `commit.cleanup` first: with `whitespace` or `verbatim`, Git would keep the
 * comment lines of the prepared message, so the commit is made with `strip`.
 *
 * @example
 * ```typescript
 * const result = await git.mergeEx(repo, 'feature-branch');
 * if (!result.success) console.log(result.conflicts);
 * ```
 */
export function mergeEx(repo: WorktreeRepo, opts: MergeControlOpts): Promise<MergeResult>;
export function mergeEx(repo: WorktreeRepo, opts?: MergeOpts & ExecOpts): Promise<MergeResult>;
export function mergeEx(
  repo: WorktreeRepo,
  branch: string,
  opts?: MergeOpts & ExecOpts,
): Promise<MergeResult>;
export async function mergeEx(
  repo: WorktreeRepo,
  branchOrOpts?: string | MergeControlOpts | (MergeOpts & ExecOpts),
  maybeOpts?: MergeOpts & ExecOpts,
): Promise<MergeResult> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const isControl =
    branchOrOpts === undefined || (typeof branchOrOpts === 'object' && branchOrOpts !== null);
  if (isControl && maybeOpts !== undefined) {
    throw new GitArgumentError('mergeEx: pass the options once, without a branch');
  }
  // Read once: merge() gets the options after awaits, and every process uses the same env.
  const opts = isControl ? undefined : snapshotOptions(maybeOpts, MERGE_OPTION_KEYS);
  const control = (
    isControl ? snapshotOptions(branchOrOpts as MergeOpts & ExecOpts, MERGE_OPTION_KEYS) : opts
  ) as (ExecOpts & { abort?: boolean; continue?: boolean; quit?: boolean }) | undefined;
  const runner = repoRunner.forCall(control?.env);
  if (control?.abort || control?.quit) {
    await (merge as (r: WorktreeRepo, b: unknown, o?: unknown) => Promise<unknown>)(
      repo,
      isControl ? control : branchOrOpts,
      opts,
    );
    return { success: true };
  }
  if (control?.continue) {
    validateOptions('merge', control);
    const signal = control.signal;
    const leading = await mergeContinueOptions(runner, context, signal);
    await runner.runOrThrow(context, [...leading, 'merge', '--continue'], { signal });
    const hash = (
      await runner.runOrThrow(context, ['rev-parse', 'HEAD'], { signal })
    ).stdout.trim();
    // `--continue` applies an autostash the stopped merge kept (`MERGE_AUTOSTASH`).
    const autostashConflicts = await unmergedPaths(runner, context, signal);
    return autostashConflicts.length > 0
      ? { success: true, hash, autostashConflicts }
      : { success: true, hash };
  }
  if (!isControl && typeof branchOrOpts !== 'string') {
    throw new GitArgumentError('mergeEx: branch must be a string');
  }

  // Without a branch Git merges the upstream, which rev-parse spells `@{upstream}`.
  const branch = isControl ? undefined : (branchOrOpts as string);
  const mergeOpts = (isControl ? control : opts) as (MergeOpts & ExecOpts) | undefined;
  const signal = mergeOpts?.signal;
  // HEAD before the merge; an unborn branch has none.
  const before = await runner.run(context, ['rev-parse', '--verify', '--quiet', 'HEAD'], {
    signal,
  });
  // The merged commits, read before the merge moves refs such as `HEAD@{1}` or `ORIG_HEAD`.
  // `git merge -` means the previously checked-out branch, which rev-parse spells `@{-1}`.
  const targets =
    branch === undefined
      ? await upstreamTargets(runner, context, signal)
      : [branch === '-' ? '@{-1}' : branch];
  const merged: string[] = [];
  for (const target of targets) {
    const resolved = await runner.run(
      context,
      ['rev-parse', '--verify', '--quiet', `${target}^{commit}`],
      { signal },
    );
    if (resolved.exitCode === 0) {
      merged.push(resolved.stdout.trim());
    }
  }
  try {
    await (branch === undefined ? merge(repo, mergeOpts) : merge(repo, branch, mergeOpts));
  } catch (error) {
    // Only a merge that stopped on conflicts is represented as a result. Other failures, such as
    // a merge refused because the index already holds unresolved entries, throw.
    if (
      !(error instanceof GitError) ||
      error.kind !== 'NonZeroExit' ||
      error.category !== 'conflict'
    ) {
      throw error;
    }
    const status = await runner.runOrThrow(context, ['status', '--porcelain=v2', '-z'], {
      signal,
    });
    const conflicts = parsePorcelainV2(status.stdout)
      .filter((entry) => entry.type === 'unmerged')
      .map((entry) => entry.path);
    if (conflicts.length === 0) {
      throw error;
    }
    return { success: false, conflicts };
  }

  const hash = (await runner.runOrThrow(context, ['rev-parse', 'HEAD'], { signal })).stdout.trim();
  // A fast-forward moves HEAD to the merged commit itself; a merge commit, `squash`,
  // `noCommit` and "already up to date" do not.
  const previous = before.exitCode === 0 ? before.stdout.trim() : undefined;
  const fastForward = hash !== previous && merged.includes(hash);
  const autostashConflicts = await unmergedPaths(runner, context, signal);
  return autostashConflicts.length > 0
    ? { success: true, hash, fastForward, autostashConflicts }
    : { success: true, hash, fastForward };
}

/**
 * The refs `git merge` with no branch merges. `@{upstream}` names only the first
 * `branch.<name>.merge` value, while Git merges all of them; with more than one, map each through
 * the remote's fetch refspecs as Git does (a remote of `.` names local refs).
 */
async function upstreamTargets(
  runner: ReturnType<typeof repoStateOf>['runner'],
  context: ReturnType<typeof repoStateOf>['context'],
  signal: AbortSignal | undefined,
): Promise<string[]> {
  const fallback = ['@{upstream}'];
  const head = await runner.run(context, ['symbolic-ref', '--quiet', 'HEAD'], { signal });
  if (head.exitCode !== 0) {
    return fallback;
  }
  const name = head.stdout.trim().replace(/^refs\/heads\//, '');
  const config = async (key: string) => {
    const result = await runner.run(context, ['config', '--get-all', key], { signal });
    return result.exitCode === 0 ? result.stdout.split('\n').filter((line) => line !== '') : [];
  };
  const values = await config(`branch.${name}.merge`);
  if (values.length <= 1) {
    return fallback;
  }
  // Git uses the last `branch.<name>.remote`; with none it merges nothing and fails.
  const remote = (await config(`branch.${name}.remote`)).at(-1);
  if (remote === undefined) {
    return fallback;
  }
  // As Git's `set_merge`: each value maps through the remote's fetch refspecs (the first
  // non-negative match, none when a negative one matches); for `.`, a value without a mapping
  // names the local ref itself.
  const refspecs = (await config(`remote.${remote}.fetch`)).map((spec) => spec.replace(/^\+/, ''));
  const negative = refspecs.filter((spec) => spec.startsWith('^')).map((spec) => spec.slice(1));
  const positive = refspecs.filter((spec) => !spec.startsWith('^') && spec.includes(':'));
  return values.flatMap((value) => {
    const tracking = negative.some((src) => matchRefspec(src, value) !== undefined)
      ? undefined
      : positive
          .map((spec) => {
            const colon = spec.indexOf(':');
            const middle = matchRefspec(spec.slice(0, colon), value);
            const dst = spec.slice(colon + 1);
            return middle === undefined || dst === '' ? undefined : dst.replace('*', () => middle);
          })
          .find((dst) => dst !== undefined);
    if (tracking !== undefined) {
      return [tracking];
    }
    return remote === '.' ? [value] : [];
  });
}

/**
 * What the `*` of a refspec source matches in `ref` ('' for an exact match without one), or
 * undefined when the source does not match.
 */
function matchRefspec(src: string, ref: string): string | undefined {
  const star = src.indexOf('*');
  if (star < 0) {
    return src === ref ? '' : undefined;
  }
  const prefix = src.slice(0, star);
  const suffix = src.slice(star + 1);
  return ref.length >= prefix.length + suffix.length &&
    ref.startsWith(prefix) &&
    ref.endsWith(suffix)
    ? ref.slice(prefix.length, ref.length - suffix.length)
    : undefined;
}

/** Unmerged paths, relative to the top of the working tree (read-only: takes no index lock). */
async function unmergedPaths(
  runner: ReturnType<typeof repoStateOf>['runner'],
  context: ReturnType<typeof repoStateOf>['context'],
  signal: AbortSignal | undefined,
): Promise<string[]> {
  const result = await runner.runOrThrow(
    context,
    // diff.relative would drop the paths outside a subdirectory handle and shorten the rest.
    ['-c', 'diff.relative=false', 'diff', '--name-only', '--diff-filter=U', '-z'],
    { signal },
  );
  return result.stdout.split('\0').filter((path) => path !== '');
}
