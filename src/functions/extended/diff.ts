import type { DiffEntry, DiffOpts, Repo } from '../../core/repo.js';
import { type ExecOpts, GitArgumentError, GitError } from '../../core/types.js';
import {
  EXEC_OPTION_KEYS,
  optionKeys,
  refusedKeys,
  snapshotOptions,
} from '../../internal/options-snapshot.js';
import { KEEP_NAME_BYTES, pathText, plainText } from '../../internal/path-bytes.js';
import { diff } from '../diff.js';

/** Output-format options `diffEx()` sets itself. */
type OutputKeys =
  | 'stat'
  | 'nameOnly'
  | 'nameStatus'
  | 'context'
  | 'nullTerminated'
  | 'patch'
  | 'patchWithRaw'
  | 'numstat'
  | 'patchWithStat'
  | 'fullIndex'
  | 'abbrev'
  | 'wordDiff'
  | 'noIndex';

const OUTPUT_KEYS: readonly OutputKeys[] = [
  'stat',
  'nameOnly',
  'nameStatus',
  'context',
  'nullTerminated',
  'patch',
  'patchWithRaw',
  'numstat',
  'patchWithStat',
  'fullIndex',
  'abbrev',
  'wordDiff',
  'noIndex',
];

/** Options of `diffEx()`: what to compare and how renames are found, not the output form. */
export type DiffExOpts = Omit<DiffOpts, OutputKeys> & {
  /** Also return the unified patch (a third `git diff`). */
  withPatch?: boolean | undefined;
};

/** One changed path with its line counts. */
export type DiffExEntry = DiffEntry & {
  /** Lines added; absent for a binary file. */
  additions?: number;
  /** Lines deleted; absent for a binary file. */
  deletions?: number;
  /** Git counted no lines because it treats the file as binary. */
  binary?: true;
};

export type DiffExResult = {
  files: DiffExEntry[];
  /** The unified patch, with `withPatch`. */
  patch?: string;
};

const NUMSTAT_RECORD = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/;

type AnyDiff = (repo: Repo, target?: string, opts?: object) => Promise<unknown>;

/** The keys of diffEx's options, output keys included so that an untyped caller's are refused. */
const DIFF_EX_OPTION_KEYS = [
  ...optionKeys<DiffOpts | DiffExOpts>({
    staged: true,
    paths: true,
    text: true,
    context: true,
    abbrev: true,
    nameOnly: true,
    nullTerminated: true,
    stat: true,
    nameStatus: true,
    patch: true,
    renameLimit: true,
    ignoreWhitespace: true,
    reverse: true,
    patchWithRaw: true,
    numstat: true,
    patchWithStat: true,
    fullIndex: true,
    detectRewrites: true,
    detectRenames: true,
    detectCopies: true,
    findCopiesHarder: true,
    pickaxe: true,
    pickaxeAll: true,
    diffFilter: true,
    mergeBase: true,
    wordDiff: true,
    ignoreSpaceChange: true,
    ignoreBlankLines: true,
    ignoreSpaceAtEol: true,
    ignoreCrAtEol: true,
    diffAlgorithm: true,
    stage: true,
    relative: true,
    withPatch: true,
  }),
  // Not in the types; kept so that the output-key check refuses an untyped caller's.
  ...refusedKeys<DiffOpts>('noIndex'),
  ...EXEC_OPTION_KEYS,
];

/**
 * Changed files with their status and line counts, and optionally the patch
 *
 * Runs `git diff` two or three times with the same selection: `--name-status -z`, then
 * `--numstat -z`, and with `withPatch` the patch. Use `diff()` to run Git once and get exactly
 * the output asked for. The runs are separate, so a change to the files between them can make
 * `files` and `patch` disagree. During a merge conflict an unmerged path is listed twice (`U`, then
 * its working-tree change), as Git lists it, and the patch is Git's combined diff (with `stage`,
 * the diff against that stage). A path that
 * `--numstat` does not count (with `ignoreWhitespace`, whether a whitespace-only change is listed
 * at all depends on the Git version) has zero counts. A merge commit against all its parents
 * (`<merge>^!`) is not read: when Git prints a combined diff for it (one status per parent), the
 * call rejects with a `ParseError`; compare two commits instead. (`<merge>^@` names only the
 * parents, so for a two-parent merge it compares the parents with each other.)
 *
 * @example
 * ```typescript
 * const { files } = await git.diffEx(repo, 'HEAD~1');
 * // [{ path: 'src/a.ts', status: 'M', additions: 3, deletions: 1 }]
 * ```
 */
export async function diffEx(
  repo: Repo,
  target?: string,
  opts?: DiffExOpts & ExecOpts,
): Promise<DiffExResult> {
  // Read once: the options are passed to three diff() calls, the later ones after awaits.
  const { withPatch, ...selection } =
    snapshotOptions(opts as (DiffExOpts & DiffOpts & ExecOpts) | undefined, DIFF_EX_OPTION_KEYS) ??
    {};
  for (const key of OUTPUT_KEYS) {
    if ((selection as Record<string, unknown>)[key] !== undefined) {
      throw new GitArgumentError(`diffEx: ${key} is set by diffEx itself`);
    }
  }
  const run = diff as unknown as AnyDiff;
  // Both lists are read with the bytes that are not valid UTF-8 kept, and paired by those bytes;
  // the names are quoted for the caller only after that, so two names that quote alike stay apart.
  const named = (await run(repo, target, {
    ...selection,
    nameStatus: true,
    [KEEP_NAME_BYTES]: true,
  })) as {
    files: DiffEntry[];
  };
  const counted = (await run(repo, target, {
    ...selection,
    numstat: true,
    nullTerminated: true,
    [KEEP_NAME_BYTES]: true,
  })) as { raw: string };
  // Both lists come out in the same order, and an unmerged path has two records in each, so the
  // records are paired by position. `--numstat` leaves out a path whose change it does not count
  // (with `ignoreWhitespace`, some Git versions list a whitespace-only change in `--name-status`
  // only): that path gets zero counts.
  const counts = parseNumstat(counted.raw);
  // With `relative`, Git prints the record of an unmerged path from the top of the working tree
  // (`sub/a.txt`) while --name-status gives it relative (`a.txt`), so that record is matched by
  // its end.
  const relative = selection.relative !== undefined && selection.relative !== false;
  const matches = (key: string, entry: DiffEntry): boolean =>
    key === keyOf(entry.oldPath, entry.path) ||
    (relative &&
      entry.status === 'U' &&
      key.length > entry.path.length &&
      key.endsWith(entry.path));
  let next = 0;
  const files = named.files.map((entry): DiffExEntry => {
    const at = counts[next];
    let count: [number, number] | 'binary' = [0, 0];
    if (at !== undefined && matches(at.key, entry)) {
      count = at.count;
      next++;
    }
    const quoted: DiffEntry = {
      ...entry,
      path: pathText(entry.path),
      ...(entry.oldPath === undefined ? {} : { oldPath: pathText(entry.oldPath) }),
    };
    return count === 'binary'
      ? { ...quoted, binary: true }
      : { ...quoted, additions: count[0], deletions: count[1] };
  });
  if (next !== counts.length) {
    // A combined diff (a merge commit against all its parents) lists in --name-status only the
    // paths that differ from every parent, while --numstat counts against the first parent.
    throw new GitError(
      'ParseError',
      'diffEx: --numstat lists paths --name-status does not, as in a combined diff of a merge commit against all its parents; compare two commits',
      { stdout: plainText(counted.raw) },
    );
  }
  if (!withPatch) {
    return { files };
  }
  const printed = (await run(repo, target, selection)) as { raw: string };
  return { files, patch: printed.raw };
}

function keyOf(oldPath: string | undefined, path: string): string {
  return oldPath === undefined ? path : `${oldPath}\0${path}`;
}

/** `--numstat -z`: `<added>\t<deleted>\t<path>\0`, or `...\t\0<old>\0<new>\0` for a rename. */
function parseNumstat(stdout: string): { key: string; count: [number, number] | 'binary' }[] {
  const counts: { key: string; count: [number, number] | 'binary' }[] = [];
  const records = stdout.split('\0');
  let i = 0;
  while (i < records.length) {
    const record = records[i++];
    if (record === undefined || record === '') {
      continue;
    }
    const match = NUMSTAT_RECORD.exec(record);
    if (!match) {
      throw new GitError('ParseError', 'diffEx: unexpected numstat record', {
        stdout: plainText(stdout),
      });
    }
    const [, added = '-', deleted = '-', rest = ''] = match;
    let key = rest;
    if (rest === '') {
      const oldPath = records[i++];
      const path = records[i++];
      if (oldPath === undefined || path === undefined) {
        throw new GitError('ParseError', 'diffEx: missing rename paths', {
          stdout: plainText(stdout),
        });
      }
      key = keyOf(oldPath, path);
    }
    counts.push({
      key,
      count: added === '-' || deleted === '-' ? 'binary' : [Number(added), Number(deleted)],
    });
  }
  return counts;
}
