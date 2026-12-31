import { checkedOptionChoice, checkedOptionValue, checkedRevision } from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type {
  BareDiffRange,
  BareRepo,
  BareStagedTarget,
  DiffEntry,
  DiffNameStatus,
  DiffOpts,
  DiffOptsWithoutTarget,
  DiffOutput,
  DiffResult,
  HasDiffOpts,
  Repo,
  WorktreeRepo,
} from '../core/repo.js';
import { type ExecOpts, GitArgumentError, GitError, type NonEmptyOperand } from '../core/types.js';
import { KEEP_NAME_BYTES, pathText, plainText } from '../internal/path-bytes.js';
import { repoStateOf } from '../internal/repo-state.js';
import { parseRecords } from '../parsers/index.js';
import { checkedPathList, exitCodeAnswer, whitespaceArgs } from './shared.js';

/** `nameOnly`: the paths alone. */
type NameOnly = { nameOnly: true };
/** `nameStatus`: each path with its status. */
type NameStatus = { nameStatus: true; nameOnly?: false | undefined };
/** Neither: Git's output as printed for the options. */
type AsPrinted = { nameOnly?: false | undefined; nameStatus?: false | undefined };
/** `nameOnly` left out but `nameStatus` not known: one of the two result objects, never names. */
type NotNameOnly = { nameOnly?: false | undefined };

const TWO_COMMIT_SUFFIX = /\^(!|-\d*)$/;

/** Options of a bare-repository `diff()` whose target is a range: `staged` and `mergeBase` refuse it. */
type BareRangeDiffOpts = DiffOpts & { staged?: false | undefined; mergeBase?: false | undefined };
/** Options of a bare-repository `diff()` that compares the index: `staged` is required. */
type BareStagedDiffOpts<M extends boolean | undefined> = DiffOptsWithoutTarget<M> & {
  staged: true;
};

/**
 * Show changes between commits, commit and working tree, etc.
 *
 * Wraps: `git -c diff.relative=false diff --no-ext-diff --no-textconv --no-color [...]`
 *
 * Paths are from the top of the working tree, and changes outside the handle's directory are
 * included, whatever `diff.relative` says, unless `relative` asks otherwise; `paths` are still
 * read from the handle's directory.
 * The result follows the options: `nameOnly` gives the paths, `nameStatus` gives `files` (each
 * path with its status), and otherwise `raw` is Git's output as printed for the options (the
 * patch by default, or the `stat`, `numstat`, ... text). No output format is added that was not
 * asked for.
 *
 * A merge commit against all its parents (`<merge>^!`, `<merge>^@`) gives a combined diff, which
 * lists only paths that differ from every parent. With `nameStatus`, a path printed with one
 * status per parent (`MM`) throws a `ParseError`; when no path differs from every parent, Git
 * prints nothing and `files` is empty.
 *
 * @example
 * ```typescript
 * const diff = await git.diff(repo, 'HEAD~1');
 * const staged = await git.diff(repo, undefined, { staged: true });
 * ```
 */
export function diff<T extends string>(
  repo: WorktreeRepo,
  target: NonEmptyOperand<T>,
  opts?: DiffOpts & AsPrinted & ExecOpts,
): Promise<DiffOutput>;
export function diff<T extends string, const M extends boolean | undefined = boolean | undefined>(
  repo: WorktreeRepo,
  target?: NonEmptyOperand<T>,
  opts?: DiffOptsWithoutTarget<M> & AsPrinted & ExecOpts,
): Promise<DiffOutput>;
export function diff<T extends string>(
  repo: WorktreeRepo,
  target: NonEmptyOperand<T>,
  opts: DiffOpts & NameOnly & ExecOpts,
): Promise<string[]>;
export function diff<T extends string, const M extends boolean | undefined = boolean | undefined>(
  repo: WorktreeRepo,
  target: NonEmptyOperand<T> | undefined,
  opts: DiffOptsWithoutTarget<M> & NameOnly & ExecOpts,
): Promise<string[]>;
export function diff<T extends string>(
  repo: WorktreeRepo,
  target: NonEmptyOperand<T>,
  opts: DiffOpts & NameStatus & ExecOpts,
): Promise<DiffNameStatus>;
export function diff<T extends string, const M extends boolean | undefined = boolean | undefined>(
  repo: WorktreeRepo,
  target: NonEmptyOperand<T> | undefined,
  opts: DiffOptsWithoutTarget<M> & NameStatus & ExecOpts,
): Promise<DiffNameStatus>;
export function diff<T extends string>(
  repo: WorktreeRepo,
  target: NonEmptyOperand<T>,
  opts?: DiffOpts & NotNameOnly & ExecOpts,
): Promise<DiffResult>;
export function diff<T extends string>(
  repo: WorktreeRepo,
  target: NonEmptyOperand<T>,
  opts?: DiffOpts & ExecOpts,
): Promise<DiffResult | string[]>;
export function diff<T extends string, const M extends boolean | undefined = boolean | undefined>(
  repo: WorktreeRepo,
  target?: NonEmptyOperand<T>,
  opts?: DiffOptsWithoutTarget<M> & NotNameOnly & ExecOpts,
): Promise<DiffResult>;
export function diff<T extends string, const M extends boolean | undefined = boolean | undefined>(
  repo: WorktreeRepo,
  target?: NonEmptyOperand<T>,
  opts?: DiffOptsWithoutTarget<M> & ExecOpts,
): Promise<DiffResult | string[]>;
/**
 * On a bare repository there is no work tree: compare two commits (`'A..B'`, `'A...B'`,
 * `'R^!'`), or the index with one revision through `staged`. A `Repo` handle of either kind
 * takes these forms too.
 */
export function diff<T extends string>(
  repo: BareRepo | Repo,
  target: BareDiffRange<T>,
  opts?: BareRangeDiffOpts & AsPrinted & ExecOpts,
): Promise<DiffOutput>;
export function diff<T extends string, const M extends boolean | undefined = boolean | undefined>(
  repo: BareRepo | Repo,
  target: BareStagedTarget<T> | undefined,
  opts: BareStagedDiffOpts<M> & AsPrinted & ExecOpts,
): Promise<DiffOutput>;
export function diff<T extends string>(
  repo: BareRepo | Repo,
  target: BareDiffRange<T>,
  opts: BareRangeDiffOpts & NameOnly & ExecOpts,
): Promise<string[]>;
export function diff<T extends string>(
  repo: BareRepo | Repo,
  target: BareDiffRange<T>,
  opts: BareRangeDiffOpts & NameStatus & ExecOpts,
): Promise<DiffNameStatus>;
export function diff<T extends string>(
  repo: BareRepo | Repo,
  target: BareDiffRange<T>,
  opts?: BareRangeDiffOpts & NotNameOnly & ExecOpts,
): Promise<DiffResult>;
export function diff<T extends string>(
  repo: BareRepo | Repo,
  target: BareDiffRange<T>,
  opts?: BareRangeDiffOpts & ExecOpts,
): Promise<DiffResult | string[]>;
export function diff<T extends string, const M extends boolean | undefined = boolean | undefined>(
  repo: BareRepo | Repo,
  target: BareStagedTarget<T> | undefined,
  opts: BareStagedDiffOpts<M> & NameOnly & ExecOpts,
): Promise<string[]>;
export function diff<T extends string, const M extends boolean | undefined = boolean | undefined>(
  repo: BareRepo | Repo,
  target: BareStagedTarget<T> | undefined,
  opts: BareStagedDiffOpts<M> & NameStatus & ExecOpts,
): Promise<DiffNameStatus>;
export function diff<T extends string, const M extends boolean | undefined = boolean | undefined>(
  repo: BareRepo | Repo,
  target: BareStagedTarget<T> | undefined,
  opts: BareStagedDiffOpts<M> & NotNameOnly & ExecOpts,
): Promise<DiffResult>;
export function diff<T extends string, const M extends boolean | undefined = boolean | undefined>(
  repo: BareRepo | Repo,
  target: BareStagedTarget<T> | undefined,
  opts: BareStagedDiffOpts<M> & ExecOpts,
): Promise<DiffResult | string[]>;
export async function diff(
  repo: Repo,
  target?: string,
  opts?: DiffOpts & ExecOpts,
): Promise<DiffResult | string[]> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('diff', opts);
  checkedBareDiff('diff', context.type === 'bare', target, opts);
  if (opts?.stage !== undefined) {
    checkedStage('diff', opts.stage, target, opts.staged);
  }
  if (opts?.mergeBase && target === undefined && !opts.staged) {
    throw new GitArgumentError(
      'diff: mergeBase needs a target revision or staged; Git rejects --merge-base alone',
    );
  }
  // diff.relative=false: the handle can be a subdirectory, where diff.relative=true in the user's
  // configuration would leave out every change outside it and shorten the paths.
  const args = [
    '-c',
    'diff.relative=false',
    'diff',
    '--no-ext-diff',
    '--no-textconv',
    '--no-color',
  ];
  if (opts?.nameOnly || opts?.nameStatus) {
    args.push('-z');
  }

  // Existing options
  if (opts?.staged) {
    args.push('--staged');
  }

  if (opts?.nameOnly) {
    args.push('--name-only');
  }
  if (opts?.nameStatus) {
    args.push('--name-status');
  }
  if (opts?.stat) {
    args.push('--stat');
  }

  if (opts?.context !== undefined) {
    args.push(`-U${opts.context}`);
  }

  if (opts?.ignoreWhitespace) {
    args.push('-w');
  }

  // New options
  if (opts?.nullTerminated) {
    args.push('-z');
  }

  if (opts?.patch) {
    args.push('-p');
  }

  if (opts?.patchWithRaw) {
    args.push('--patch-with-raw');
  }

  if (opts?.numstat) {
    args.push('--numstat');
  }

  if (opts?.patchWithStat) {
    args.push('--patch-with-stat');
  }

  if (opts?.fullIndex) {
    args.push('--full-index');
  }

  if (opts?.abbrev !== undefined) {
    args.push(`--abbrev=${opts.abbrev}`);
  }

  if (opts?.reverse) {
    args.push('-R');
  }

  checkedOptionChoice(
    'diff',
    'detectRewrites',
    opts?.detectRewrites,
    typeof opts?.detectRewrites === 'boolean' ||
      (typeof opts?.detectRewrites === 'string' && opts.detectRewrites !== ''),
    "a boolean or a similarity such as '50%'",
  );
  if (opts?.detectRewrites !== undefined) {
    if (opts.detectRewrites === true) {
      args.push('-B');
    } else if (typeof opts.detectRewrites === 'string') {
      args.push(`-B${opts.detectRewrites}`);
    }
  }

  checkedOptionChoice(
    'diff',
    'detectRenames',
    opts?.detectRenames,
    typeof opts?.detectRenames === 'boolean' ||
      (typeof opts?.detectRenames === 'string' && opts.detectRenames !== ''),
    "a boolean, 'no' or a similarity such as '50%'",
  );
  if (opts?.detectRenames !== undefined) {
    if (opts.detectRenames === true) {
      args.push('-M');
    } else if (opts.detectRenames === 'no') {
      args.push('--no-renames');
    } else if (typeof opts.detectRenames === 'string') {
      args.push(`-M${opts.detectRenames}`);
    }
  }

  checkedOptionChoice(
    'diff',
    'detectCopies',
    opts?.detectCopies,
    typeof opts?.detectCopies === 'boolean' ||
      (typeof opts?.detectCopies === 'string' && opts.detectCopies !== ''),
    "a boolean or a similarity such as '50%'",
  );
  if (opts?.detectCopies !== undefined) {
    if (opts.detectCopies === true) {
      args.push('-C');
    } else if (typeof opts.detectCopies === 'string') {
      args.push(`-C${opts.detectCopies}`);
    }
  }

  if (opts?.findCopiesHarder) {
    args.push('--find-copies-harder');
  }

  if (opts?.renameLimit !== undefined) {
    args.push(`-l${opts.renameLimit}`);
  }

  // An empty pickaxe is forwarded as its own word (`-S ''`; a bare `-S` would take the next
  // word). Git's own handling varies by version (2.43 aborts in diffcore-pickaxe, newer Git
  // refuses it), and omitting it would run a diff without pickaxe, so the executing Git decides.
  if (opts?.pickaxe !== undefined) {
    args.push(...(opts.pickaxe === '' ? ['-S', ''] : [`-S${opts.pickaxe}`]));
  }

  if (opts?.pickaxeAll) {
    args.push('--pickaxe-all');
  }

  if (opts?.diffFilter !== undefined) {
    args.push(`--diff-filter=${opts.diffFilter}`);
  }

  if (opts?.text) {
    args.push('--text');
  }

  if (opts?.mergeBase) {
    args.push('--merge-base');
  }

  if (opts?.wordDiff !== undefined) {
    args.push(`--word-diff=${checkedOptionValue('diff', 'wordDiff', opts.wordDiff)}`);
  }

  args.push(...whitespaceArgs('diff', opts));

  if (opts?.stage !== undefined) {
    args.push(`--${opts.stage}`);
  }

  // An explicit --relative overrides the diff.relative=false set above.
  if (typeof opts?.relative === 'string') {
    args.push(`--relative=${opts.relative}`);
  } else if (opts?.relative) {
    args.push('--relative');
  }

  if (target !== undefined) {
    args.push(checkedRevision('diff', 'target', target));
  }

  const paths = opts?.paths === undefined ? [] : checkedPathList('diff', 'paths', opts.paths);
  // The separator also comes after a target with no paths, so Git reads the target as a
  // revision even when a file of the same name exists, instead of diffing that file.
  if (paths.length > 0 || target !== undefined) {
    args.push('--', ...paths);
  }

  const keepBytes =
    (opts as { [KEEP_NAME_BYTES]?: boolean } | undefined)?.[KEEP_NAME_BYTES] === true;
  const names = opts?.nameOnly || opts?.nameStatus || keepBytes;
  const result = await (names
    ? runner.runNamesOrThrow(context, args, { signal: opts?.signal })
    : runner.runOrThrow(context, args, { signal: opts?.signal }));
  const nameOf = keepBytes ? (name: string) => name : pathText;

  if (opts?.nameOnly) {
    return parseRecords(result.stdout).map(nameOf);
  }
  if (opts?.nameStatus) {
    const records = parseRecords(result.stdout);
    const files: DiffEntry[] = [];
    for (let i = 0; i < records.length; ) {
      const code = records[i++]!;
      if (/^[AMDRTCUXB]{2,}$/.test(code)) {
        // A merge commit against all its parents (`<merge>^!`, `<merge>^@`) gives a combined
        // diff, with one status letter per parent.
        throw new GitError(
          'ParseError',
          'diff: nameStatus does not read a combined diff (one status per parent); compare two commits',
          { stdout: plainText(result.stdout) },
        );
      }
      if (!/^[AMDRTCUXB][0-9]*$/.test(code)) {
        throw new GitError('ParseError', 'Invalid diff status');
      }
      const source = records[i++];
      const oldPath = source === undefined ? undefined : nameOf(source);
      const renamed = code[0] === 'R' || code[0] === 'C';
      const destination = renamed ? records[i++] : source;
      const path = destination === undefined ? undefined : nameOf(destination);
      if (oldPath === undefined || path === undefined) {
        throw new GitError('ParseError', 'Missing diff path');
      }
      files.push({
        status: code[0] as DiffEntry['status'],
        path,
        ...(renamed ? { oldPath, similarity: Number(code.slice(1)) } : {}),
        ...(!renamed && code.length > 1 ? { dissimilarity: Number(code.slice(1)) } : {}),
      });
    }
    return { files };
  }
  return { raw: result.stdout };
}

/**
 * Whether `git diff` finds any difference
 *
 * Wraps: `git -c diff.relative=false diff --quiet --no-ext-diff --no-textconv --no-renames
 * [--staged] [-w] [-b] [--ignore-space-at-eol] [--ignore-cr-at-eol]
 * [--base|--ours|--theirs] [<target>] -- [<paths>]`
 *
 * Compares the working tree with the index by default, the index with `target` (or `HEAD`)
 * with `staged`, and the working tree with `target` when `target` is given without `staged`.
 * A range target such as `A..B` compares those two commits (with `staged`, Git refuses it and
 * this throws). `target` is always a revision, never a path: `--` follows it.
 * Changes outside the handle's directory count, whatever `diff.relative` says.
 * Untracked files are not differences. Renames are not detected (`--no-renames`), so a renamed
 * file always counts as a difference, even with `ignoreWhitespace` or the other whitespace options. Git answers with its exit code: 1 is `true` and 0 is
 * `false`. Any other failure, such as an unknown revision (exit 128) or a cancelled call,
 * throws `GitError`.
 *
 * @example
 * ```typescript
 * const dirty = await git.hasDiff(repo);
 * const stagedChanges = await git.hasDiff(repo, undefined, { staged: true });
 * ```
 */
export function hasDiff<T extends string>(
  repo: WorktreeRepo,
  target?: NonEmptyOperand<T>,
  opts?: HasDiffOpts & ExecOpts,
): Promise<boolean>;
/**
 * On a bare repository there is no work tree: compare two commits (`'A..B'`, `'A...B'`,
 * `'R^!'`), or the index with one revision through `staged`. A `Repo` handle of either kind
 * takes these forms too.
 */
export function hasDiff<T extends string>(
  repo: BareRepo | Repo,
  target: BareDiffRange<T>,
  opts?: HasDiffOpts & { staged?: false | undefined } & ExecOpts,
): Promise<boolean>;
export function hasDiff<T extends string>(
  repo: BareRepo | Repo,
  target: BareStagedTarget<T> | undefined,
  opts: HasDiffOpts & { staged: true } & ExecOpts,
): Promise<boolean>;
export async function hasDiff(
  repo: Repo,
  target?: string,
  opts?: HasDiffOpts & ExecOpts,
): Promise<boolean> {
  const paths = opts?.paths === undefined ? [] : checkedPathList('hasDiff', 'paths', opts.paths);
  checkedBareDiff('hasDiff', repoStateOf(repo).context.type === 'bare', target, opts);
  // `--no-renames`: with `-w`, a pure rename compares equal contents and would answer "no
  // difference"; a yes/no answer needs no rename detection anyway.
  // diff.relative=false: from a subdirectory handle, diff.relative=true would ignore every change
  // outside it and answer `false`.
  const args = [
    '-c',
    'diff.relative=false',
    'diff',
    '--quiet',
    '--no-ext-diff',
    '--no-textconv',
    '--no-renames',
  ];
  if (opts?.staged) {
    args.push('--staged');
  }
  if (opts?.ignoreWhitespace) {
    args.push('-w');
  }
  // diffAlgorithm is not read here: the algorithm never changes whether there is a difference.
  args.push(
    ...whitespaceArgs('hasDiff', {
      ...opts,
      ignoreBlankLines: undefined,
      diffAlgorithm: undefined,
    }),
  );
  if (opts?.stage !== undefined) {
    args.push(`--${checkedStage('hasDiff', opts.stage, target, opts.staged)}`);
  }
  if (target !== undefined) {
    args.push(checkedRevision('hasDiff', 'target', target));
  }
  // Always end the revisions with `--`, so a target that names a file is not read as a path.
  args.push('--', ...paths);
  return await exitCodeAnswer(repo, args, false, opts);
}

/**
 * A bare repository has no work tree, so without `staged` Git needs a range of two revisions
 * (`git diff <rev>` alone dies with "this operation must be run in a work tree"). With `staged`,
 * Git compares the index (empty unless something wrote one) with a revision. `mergeBase` without
 * `staged` compares with the work tree, and Git refuses it with a range.
 *
 * The check reads the form of the word only. A word of a two-commit form that names one commit
 * when Git resolves it (`R^!` or `R^-` on a root commit, `M^@` on a commit with one parent, a word
 * that is one object with `..` in it) passes and fails in Git with "this operation must be run in
 * a work tree" (a `GitError`).
 */
function checkedBareDiff(
  method: string,
  bare: boolean,
  target: string | undefined,
  opts: { staged?: boolean; mergeBase?: boolean } | undefined,
): void {
  if (!bare) {
    return;
  }
  if (opts?.staged) {
    // Git compares the index with one revision: it refuses two with its usage, and a lone `..`
    // as a path outside the repository.
    if (
      typeof target === 'string' &&
      (target === '..' || (twoRevisions(target) && !maybeOneObject(target)))
    ) {
      throw new GitArgumentError(`${method}: staged compares the index with one revision`);
    }
    return;
  }
  if (opts?.mergeBase) {
    throw new GitArgumentError(`${method}: mergeBase needs staged in a bare repository`);
  }
  // An empty target is left to the revision check, which names it.
  if (target === '') {
    return;
  }
  // `M^@` names every parent: two commits for a merge; one commit, or three or more, are left to
  // Git. Git 2.43 and later (checked) refuse three or more with "no merge given, only parents";
  // older Git may read the first parent as the merge and show a combined diff instead.
  if (typeof target !== 'string' || !(twoRevisions(target) || target.endsWith('^@'))) {
    throw new GitArgumentError(
      `${method}: a bare repository has no work tree; ` +
        'pass two commits (A..B, A...B, R^!, M^@) or staged',
    );
  }
}

/**
 * A word with a `:` or `{` before its first `..` may still name one object (`:/fix..typo`,
 * `HEAD^{/a..b}`): Git reads it as one revision when the split does not resolve, so it is left to
 * Git.
 */
function maybeOneObject(target: string): boolean {
  const dots = target.indexOf('..');
  return dots > 0 && /[:{]/.test(target.slice(0, dots));
}

/** `A..B` and `A...B` (an end may be omitted, but not both of `..`), `R^!` and `R^-<n>`. */
function twoRevisions(target: string): boolean {
  return (target.includes('..') && target !== '..') || TWO_COMMIT_SUFFIX.test(target);
}

/** A `stage` option: `base`, `ours` or `theirs`, which Git refuses with `--cached` or a revision. */
function checkedStage(
  command: 'diff' | 'hasDiff',
  stage: unknown,
  target: string | undefined,
  staged: unknown,
): string {
  checkedOptionChoice(
    command,
    'stage',
    stage,
    ['base', 'ours', 'theirs'].includes(stage as string),
    "'base', 'ours' or 'theirs'",
  );
  if (target !== undefined || staged) {
    throw new GitArgumentError(
      `${command}: stage compares the working tree with the index; Git refuses it with staged or a target`,
    );
  }
  return stage as string;
}
