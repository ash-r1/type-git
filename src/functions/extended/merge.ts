import { validateOptions } from '../../core/option-rules.js';
import type { MergeControlOpts, MergeOpts, MergeResult, WorktreeRepo } from '../../core/repo.js';
import { type ExecOpts, GitArgumentError, GitError } from '../../core/types.js';
import { mergeContinueOptions } from '../../internal/continue-editor.js';
import { EXEC_OPTION_KEYS, optionKeys, snapshotOptions } from '../../internal/options-snapshot.js';
import { pathText } from '../../internal/path-bytes.js';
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
 * upstream, as `merge()` does, and `fastForward` compares the new HEAD with `@{upstream}`. With
 * several `branch.<name>.merge` values Git merges them all; `fastForward` is then `true` when the
 * new HEAD is a commit that a ref or one of the values named before the merge (the merge commit a
 * merge makes is new). Every merge without a branch reads the current branch and its
 * `branch.<name>.merge` values first; with several values it also lists the refs and resolves each
 * value. A merge commit identical to one a ref already names (the same parents, tree, message and
 * dates, as with fixed `GIT_COMMITTER_DATE`) reads as a fast-forward.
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
  // Without a branch, `@{upstream}` names the first `branch.<name>.merge` value; Git merges every
  // value (see `knownCommits()` below).
  const target = branch === undefined ? '@{upstream}' : branch === '-' ? '@{-1}' : branch;
  const merged = new Set<string>();
  const resolved = await runner.run(
    context,
    ['rev-parse', '--verify', '--quiet', `${target}^{commit}`],
    { signal },
  );
  if (resolved.exitCode === 0) {
    merged.add(resolved.stdout.trim());
  }
  if (branch === undefined) {
    // With several upstreams Git may fast-forward to one that `@{upstream}` does not name, through
    // the remote's fetch refspecs or to a value that is a commit ID. A fast-forward lands on a
    // commit that existed before the merge, while the merge commit a merge makes is new (unless it
    // is identical to an earlier one, as with fixed commit dates): so every
    // commit a ref names, and every value that names a commit, is read now. A ref made after the
    // merge (by a `post-merge` hook, say) is then no sign of a fast-forward.
    for (const commit of await knownCommits(runner, context, signal)) {
      merged.add(commit);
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
      error.category !== 'conflict' ||
      error.isUnresolvedConflict()
    ) {
      throw error;
    }
    const status = await runner.runNamesOrThrow(context, ['status', '--porcelain=v2', '-z'], {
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
  // A fast-forward moves HEAD to a merged commit itself (with `noCommit` too, when Git can
  // fast-forward); a merge commit, `squash` and "already up to date" do not.
  const previous = before.exitCode === 0 ? before.stdout.trim() : undefined;
  const fastForward = hash !== previous && merged.has(hash);
  const autostashConflicts = await unmergedPaths(runner, context, signal);
  return autostashConflicts.length > 0
    ? { success: true, hash, fastForward, autostashConflicts }
    : { success: true, hash, fastForward };
}

/**
 * The commits a merge without a branch may fast-forward to, beyond `@{upstream}`: with more than
 * one `branch.<name>.merge` value, the commit of every ref (and the object an annotated tag points
 * at) and of every value that names a commit.
 * Empty with one value (or none, or a detached HEAD), where `@{upstream}` is the commit Git merges.
 */
async function knownCommits(
  runner: ReturnType<typeof repoStateOf>['runner'],
  context: ReturnType<typeof repoStateOf>['context'],
  signal: AbortSignal | undefined,
): Promise<string[]> {
  const current = await runner.run(context, ['symbolic-ref', '--quiet', 'HEAD'], { signal });
  if (current.exitCode !== 0) {
    return [];
  }
  const name = current.stdout.trim().replace(/^refs\/heads\//, '');
  const values = (
    await runner.run(context, ['config', '--get-all', `branch.${name}.merge`], { signal })
  ).stdout
    .split('\n')
    .filter((line) => line !== '');
  if (values.length < 2) {
    return [];
  }
  // `%(*objectname)` is the object an annotated tag points at: a fetch refspec can map an upstream
  // to a tag, and Git merges the commit it tags.
  const commits = (
    await runner.runOrThrow(context, ['for-each-ref', '--format=%(objectname) %(*objectname)'], {
      signal,
    })
  ).stdout
    .split(/\s+/)
    .filter((id) => id !== '');
  // A value that starts with `-` would be read as an option; Git does not merge one either.
  for (const value of values.filter((line) => !line.startsWith('-'))) {
    const named = await runner.run(
      context,
      ['rev-parse', '--verify', '--quiet', `${value}^{commit}`],
      { signal },
    );
    if (named.exitCode === 0) {
      commits.push(named.stdout.trim());
    }
  }
  return commits;
}

/** Unmerged paths, relative to the top of the working tree (read-only: takes no index lock). */
async function unmergedPaths(
  runner: ReturnType<typeof repoStateOf>['runner'],
  context: ReturnType<typeof repoStateOf>['context'],
  signal: AbortSignal | undefined,
): Promise<string[]> {
  const result = await runner.runNamesOrThrow(
    context,
    // diff.relative would drop the paths outside a subdirectory handle and shorten the rest.
    ['-c', 'diff.relative=false', 'diff', '--name-only', '--diff-filter=U', '-z'],
    { signal },
  );
  return result.stdout
    .split('\0')
    .filter((path) => path !== '')
    .map(pathText);
}
