import type { LogLineRangeLiteral } from '../constraints/log-line-range.js';
import { validLogLineRange } from '../constraints/log-line-range.js';
import type { NonEmptyRevision } from '../core/literal-values.js';
import { checkedRevision } from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type { Commit, LogLineRangeOpts, LogOpts, Repo } from '../core/repo.js';
import { type ExecOpts, GitArgumentError } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import {
  GIT_LOG_FORMAT,
  type ParsedCommit,
  parseFullDecorations,
  parseGitLogWithExtras,
} from '../parsers/index.js';
import { checkedPathList } from './shared.js';

/** The `ref` option: a literal `''` is a type error, as Git rejects an empty revision. */
type RefLiteral<Ref> = { ref?: NonEmptyRevision<Ref> | undefined };

/**
 * Get commit log
 *
 * Wraps: `git log`
 *
 * @example
 * ```typescript
 * const commits = await git.log(repo, { maxCount: 10 });
 * ```
 */
export function log<Ref extends string = string>(
  repo: Repo,
  opts?: LogOpts & ExecOpts & RefLiteral<Ref>,
): Promise<Commit[]>;
export async function log(repo: Repo, opts?: LogOpts & ExecOpts): Promise<Commit[]> {
  return readLog(repo, 'log', opts, []);
}

/**
 * A line range as `git log -L` reads it: `<start>,<end>:<file>` or `:<funcname>:<file>`. A literal
 * Git refuses before reading the repository (a missing file name, a nonpositive line number, a
 * zero relative length, an unterminated `/regex/`) is a type error; other text is checked when the
 * function runs.
 */
export type LineRange<T extends string> = LogLineRangeLiteral<T> extends true ? T : never;
/**
 * `R` when every literal range in it is one Git may accept; a refused element becomes `never`, and
 * so does an empty list, which names no range.
 */
type LineRanges<R> = R extends string
  ? LineRange<R>
  : R extends readonly []
    ? never
    : { readonly [I in keyof R]: R[I] extends string ? LineRange<R[I]> : R[I] };

/**
 * Get the commits that changed some lines of a file
 *
 * Wraps: `git log -L<range> [-L<range>...] [<ref>]`
 *
 * Each range is in Git's form: `10,20:src/a.ts`, `10,+5:src/a.ts`, `/^function main/,+3:a.ts`,
 * `:main:src/a.ts` (the function Git finds by its funcname pattern). The file is relative to
 * `repo.workdir`, the directory the repository was opened at. Git follows the lines across
 * renames (type-git passes `--find-renames`, so `diff.renames=false` does not turn that off). It
 * resolves the file, the regular expressions and the line numbers in the commit it starts from
 * (`ref`, or `HEAD`), and fails when the file is not there or a range starts past its end.
 * The commits come back as from `log()`; the line diffs are not read.
 * To ask whether one commit changed the lines, pass `ref: '<commit>^!'`: the result is that
 * commit, or empty when it left them alone.
 *
 * @example
 * ```typescript
 * const commits = await git.logLineRange(repo, '10,20:src/index.ts', { maxCount: 5 });
 * ```
 */
export function logLineRange<
  const R extends string | readonly string[],
  Ref extends string = string,
>(
  repo: Repo,
  ranges: R & LineRanges<R>,
  opts?: LogLineRangeOpts & ExecOpts & RefLiteral<Ref>,
): Promise<Commit[]>;
export async function logLineRange(
  repo: Repo,
  ranges: unknown,
  opts?: LogLineRangeOpts & ExecOpts,
): Promise<Commit[]> {
  const list: readonly unknown[] =
    typeof ranges === 'string' ? [ranges] : Array.isArray(ranges) ? [...ranges] : [];
  if (list.length === 0) {
    throw new GitArgumentError('logLineRange: ranges must name at least one line range');
  }
  for (const range of list) {
    if (!validLogLineRange(range)) {
      throw new GitArgumentError(
        `logLineRange: ${JSON.stringify(range)} is not a line range Git accepts ` +
          '(<start>,<end>:<file> or :<funcname>:<file>, lines from 1, a nonzero length)',
      );
    }
  }
  // Only reachable through a cast: LogLineRangeOpts leaves these keys out.
  const loose = opts as Record<string, unknown> | undefined;
  for (const key of ['all', 'branches', 'tags', 'remotes', 'follow'] as const) {
    const value = loose?.[key];
    if (value === true || (key !== 'all' && key !== 'follow' && typeof value === 'string')) {
      throw new GitArgumentError(`logLineRange: ${key} is not accepted with line ranges`);
    }
  }
  // exclude is passed on: with no selector before it, Git ignores it, as log() describes.
  const glob = loose?.glob;
  if (Array.isArray(glob) ? glob.length > 0 : glob !== undefined) {
    throw new GitArgumentError('logLineRange: glob is not accepted with line ranges');
  }
  const paths = loose?.paths;
  if (Array.isArray(paths) ? paths.length > 0 : paths !== undefined) {
    throw new GitArgumentError('logLineRange: paths is not accepted with line ranges');
  }
  // The keys LogLineRangeOpts leaves out were refused above when set. The options object itself
  // is passed on, as log() passes it, so getters and inherited values are read as log() reads
  // them.
  return readLog(
    repo,
    'logLineRange',
    opts as (LogOpts & ExecOpts) | undefined,
    list.map((range) => `-L${range as string}`),
  );
}

async function readLog(
  repo: Repo,
  command: 'log' | 'logLineRange',
  opts: (LogOpts & ExecOpts) | undefined,
  lineRanges: readonly string[],
): Promise<Commit[]> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const { args, decorate, source } = logInvocation(opts, ['--no-patch'], command, lineRanges);
  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
  return parseGitLogWithExtras(result.stdout, Number(decorate) + Number(source)).map(
    ({ commit, extras }) => commitOf(commit, extras, decorate, source),
  );
}

/**
 * The argv of `git log` for these options, with `output` (`--no-patch`, `--name-status`, ...)
 * after the fixed options, and which extra fields follow the fixed format.
 *
 * @internal
 */
export function logInvocation(
  opts: LogOpts | undefined,
  output: readonly string[],
  command: 'log' | 'logLineRange' | 'logFiles' = 'log',
  lineRanges: readonly string[] = [],
): { args: string[]; decorate: boolean; source: boolean } {
  validateOptions('log', opts);
  const base = opts?.useMailmap
    ? GIT_LOG_FORMAT.replace('%an', '%aN')
        .replace('%ae', '%aE')
        .replace('%cn', '%cN')
        .replace('%ce', '%cE')
    : GIT_LOG_FORMAT;
  // Extra fields follow the fixed ones in this order: %D (decorations), then %S (source).
  const decorate = opts?.decorate === true;
  const source = opts?.source === true;
  const format = `${base}${decorate ? '%x00%D' : ''}${source ? '%x00%S' : ''}`;
  const args = [
    'log',
    '-z',
    ...output,
    '--no-notes',
    '--no-show-signature',
    '--no-color',
    '--encoding=UTF-8',
    `--format=${format}`,
  ];

  if (opts?.maxCount !== undefined) {
    args.push(`-n${opts.maxCount}`);
  }

  if (opts?.skip !== undefined) {
    args.push(`--skip=${opts.skip}`);
  }

  // Date filters (since/after and until/before are aliases)
  if (opts?.since !== undefined) {
    const since = opts.since instanceof Date ? opts.since.toISOString() : opts.since;
    args.push(`--since=${since}`);
  }
  if (opts?.after !== undefined) {
    const after = opts.after instanceof Date ? opts.after.toISOString() : opts.after;
    args.push(`--after=${after}`);
  }

  if (opts?.until !== undefined) {
    const until = opts.until instanceof Date ? opts.until.toISOString() : opts.until;
    args.push(`--until=${until}`);
  }
  if (opts?.before !== undefined) {
    const before = opts.before instanceof Date ? opts.before.toISOString() : opts.before;
    args.push(`--before=${before}`);
  }

  if (opts?.author !== undefined) {
    args.push(`--author=${opts.author}`);
  }

  for (const pattern of patterns('grep', opts)) {
    args.push(`--grep=${pattern}`);
  }

  if (opts?.committer !== undefined) {
    args.push(`--committer=${opts.committer}`);
  }

  if (opts?.ignoreCase) {
    args.push('--regexp-ignore-case');
  }

  if (opts?.allMatch) {
    args.push('--all-match');
  }

  if (opts?.invertGrep) {
    args.push('--invert-grep');
  }

  // Git 2.25 returns no commits for an empty -S or -G, and newer Git refuses it.
  for (const key of ['pickaxe', 'pickaxeGrep'] as const) {
    if (opts?.[key] === '') {
      throw new GitArgumentError(`${command}: ${key} must not be empty`);
    }
  }
  if (opts?.pickaxe !== undefined) {
    args.push(`-S${opts.pickaxe}`);
  }

  if (opts?.pickaxeGrep !== undefined) {
    args.push(`-G${opts.pickaxeGrep}`);
  }

  if (opts?.pickaxeRegex) {
    args.push('--pickaxe-regex');
  }

  if (opts?.pickaxeAll) {
    args.push('--pickaxe-all');
  }

  if (opts?.diffFilter !== undefined) {
    args.push(`--diff-filter=${opts.diffFilter}`);
  }

  if (opts?.follow) {
    args.push('--follow');
  }

  // Git clears --exclude patterns after the next --all, --branches, --tags, --remotes or --glob,
  // so they are repeated before each of those (several --glob, when exclude is given).
  const exclude = patterns('exclude', opts).map((pattern) => `--exclude=${pattern}`);
  const selectors: string[] = [];
  if (opts?.all) {
    selectors.push('--all');
  }
  for (const key of ['branches', 'tags', 'remotes'] as const) {
    const value = opts?.[key];
    if (value === true) {
      selectors.push(`--${key}`);
    } else if (typeof value === 'string') {
      selectors.push(`--${key}=${value}`);
    }
  }
  for (const pattern of patterns('glob', opts)) {
    selectors.push(`--glob=${pattern}`);
  }
  for (const selector of selectors) {
    args.push(...exclude, selector);
  }
  // Without a selector Git reads the patterns and ignores them; they are passed on as given.
  if (selectors.length === 0) {
    args.push(...exclude);
  }

  if (opts?.order !== undefined) {
    args.push(`--${opts.order}-order`);
  }

  if (opts?.firstParent) {
    args.push('--first-parent');
  }

  // New options

  if (opts?.useMailmap) {
    args.push('--use-mailmap');
  }

  if (opts?.merges) {
    args.push('--merges');
  }

  if (opts?.noMerges) {
    args.push('--no-merges');
  }

  if (opts?.ancestryPath) {
    args.push('--ancestry-path');
  }

  if (opts?.reverse) {
    args.push('--reverse');
  }

  if (decorate) {
    // Full names keep `%D` unambiguous: every ref starts with `refs/`, so the markers `HEAD`,
    // `grafted` and `replaced` cannot be mistaken for a branch of the same name.
    args.push('--decorate=full');
  }
  // Without decorate the filters reach Git too, where they change nothing in the result.
  for (const pattern of patterns('decorateRefs', opts)) {
    args.push(`--decorate-refs=${pattern}`);
  }
  for (const pattern of patterns('decorateRefsExclude', opts)) {
    args.push(`--decorate-refs-exclude=${pattern}`);
  }

  if (source) {
    args.push('--source');
  }

  if (lineRanges.length > 0) {
    // Attached (-L<range>), so a range starting with '-' stays the value of -L. `-L` follows
    // the lines across renames only while rename detection is on, which `diff.renames=false`
    // turns off; --find-renames keeps it on whatever the config says.
    args.push('--find-renames', ...lineRanges);
  }

  // ref must be placed after all options (positional argument)
  if (opts?.ref !== undefined) {
    args.push(checkedRevision(command, 'ref', opts.ref));
  }

  // A string spread here would become one path per character.
  const paths = opts?.paths === undefined ? [] : checkedPathList(command, 'paths', opts.paths);
  // The separator also comes after a ref with no paths, so Git reads the ref as a revision even
  // when a file of the same name exists, instead of filtering by that file.
  if (paths.length > 0 || opts?.ref !== undefined) {
    args.push('--', ...paths);
  } else if (lineRanges.length > 0) {
    // Ends the revisions, so a ref that is also a file name is read as a revision. logLineRange
    // takes no paths (Git 2.30 and later refuse a pathspec next to -L), so none follow.
    args.push('--');
  }

  return { args, decorate, source };
}

/**
 * One parsed `git log` record as a {@link Commit}.
 *
 * @internal
 */
export function commitOf(
  p: ParsedCommit,
  extras: string[],
  decorate: boolean,
  source: boolean,
): Commit {
  return {
    hash: p.hash,
    abbrevHash: p.abbrevHash,
    parents: p.parents,
    author: {
      name: p.authorName,
      email: p.authorEmail,
      timestamp: p.authorTimestamp,
    },
    committer: {
      name: p.committerName,
      email: p.committerEmail,
      timestamp: p.committerTimestamp,
    },
    subject: p.subject,
    body: p.body,
    ...(decorate ? { decorations: parseFullDecorations(extras[0]!) } : {}),
    ...(source ? { source: extras[decorate ? 1 : 0]! } : {}),
  };
}

function patterns(
  key: 'decorateRefs' | 'decorateRefsExclude' | 'grep' | 'glob' | 'exclude',
  opts?: LogOpts,
): string[] {
  const value = opts?.[key];
  // An empty pattern goes to Git as `git log` would pass it.
  return value === undefined ? [] : typeof value === 'string' ? [value] : value;
}
