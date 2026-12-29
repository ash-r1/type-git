import { validateOptions, validatePathInput } from '../core/option-rules.js';
import type {
  LsFilesEntry,
  LsFilesEol,
  LsFilesOpts,
  LsFilesStage,
  LsFilesTag,
  WorktreeRepo,
} from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { EXEC_OPTION_KEYS, optionKeys, snapshotOptions } from '../internal/options-snapshot.js';
import { repoStateOf } from '../internal/repo-state.js';
import { checkedPathList } from './shared.js';

const LS_FILES_OPTION_KEYS = [
  ...optionKeys<LsFilesOpts>({
    cached: true,
    deleted: true,
    modified: true,
    others: true,
    ignored: true,
    killed: true,
    unmerged: true,
    stage: true,
    tags: true,
    eol: true,
    directory: true,
    noEmptyDirectory: true,
    exclude: true,
    excludeFrom: true,
    excludeStandard: true,
    errorUnmatch: true,
    withTree: true,
    recurseSubmodules: true,
    deduplicate: true,
    sparse: true,
    paths: true,
  }),
  ...EXEC_OPTION_KEYS,
];

const FLAGS = [
  ['cached', '--cached'],
  ['deleted', '--deleted'],
  ['modified', '--modified'],
  ['others', '--others'],
  ['ignored', '--ignored'],
  ['killed', '--killed'],
  ['unmerged', '--unmerged'],
  ['stage', '--stage'],
  ['tags', '-t'],
  ['eol', '--eol'],
  ['directory', '--directory'],
  ['noEmptyDirectory', '--no-empty-directory'],
  ['excludeStandard', '--exclude-standard'],
  ['errorUnmatch', '--error-unmatch'],
  ['recurseSubmodules', '--recurse-submodules'],
  ['deduplicate', '--deduplicate'],
  ['sparse', '--sparse'],
] as const;

const TAGS: ReadonlySet<string> = new Set(['H', 'S', 'M', 'R', 'C', 'K', '?']);
const STAGE = /^([0-7]{6}) ([0-9a-f]{40}(?:[0-9a-f]{24})?) ([0-3])\t/;
const EOL = /^i\/(\S*) +w\/(\S*) +attr\/(.*)$/;

/**
 * Refuse options that would change nothing in the combination given: Git accepts them and ignores
 * them. Checked here rather than in the constraint table: each such rule multiplies the size of the
 * option type, and with them the type cost of a call grew several times over.
 */
function refuseUnusedOptions(opts: (LsFilesOpts & ExecOpts) | undefined): void {
  if (opts === undefined) {
    return;
  }
  const unused = (message: string): never => {
    throw new GitArgumentError(`lsFiles: ${message}`);
  };
  // The directory scan of others, ignored and killed applies exclude patterns and --directory.
  if (opts.others !== true && opts.ignored !== true && opts.killed !== true) {
    const given = [
      opts.exclude !== undefined && opts.exclude.length > 0 ? 'exclude' : undefined,
      opts.excludeFrom !== undefined && opts.excludeFrom !== '' ? 'excludeFrom' : undefined,
      opts.excludeStandard === true ? 'excludeStandard' : undefined,
    ].filter((key) => key !== undefined);
    if (given.length > 0) {
      unused(
        `${given.join(', ')} filter only untracked, ignored and killed files; pass others, ignored or killed with them (without any, Git lists every matching tracked file).`,
      );
    }
  }
  if (opts.directory === true && opts.others !== true && opts.killed !== true) {
    unused(
      'directory changes only how untracked (others) and killed files are listed; pass others or killed with it.',
    );
  }
  if (opts.noEmptyDirectory === true && opts.directory !== true) {
    unused(
      'noEmptyDirectory changes only the directories that directory lists; pass directory with it.',
    );
  }
  if (opts.errorUnmatch === true && (opts.paths === undefined || opts.paths.length === 0)) {
    unused('errorUnmatch checks the given paths; pass paths with it.');
  }
  if (
    opts.deduplicate === true &&
    (opts.tags === true || opts.stage === true || opts.unmerged === true)
  ) {
    unused(
      'Git turns deduplicate off when it prints tags or stages; leave it out with tags, stage or unmerged.',
    );
  }
}

/** Whether `stage` or `unmerged` asks for the index entry fields. */
type StageFlag<S, U> = [S] extends [true]
  ? true
  : [U] extends [true]
    ? true
    : [S] extends [false | undefined]
      ? [U] extends [false | undefined]
        ? false
        : boolean
      : boolean;

/**
 * List files in the index and the working tree
 *
 * Wraps: `git ls-files -z [<options>] [-- <path>...]`
 *
 * Runs `git ls-files` once in `repo.workdir` and returns one entry per record Git prints. When the
 * handle was opened at a subdirectory, Git lists only the files under it, and both the returned
 * paths and `paths` are relative to it; otherwise they are from the top of the working tree. Paths
 * are returned as Git stores them, with no
 * quoting. A path can appear more than once: once per stage of an unmerged entry, and once per
 * selector that matches it (pass `deduplicate` to list it once).
 *
 * The fields of an entry follow the options: `tag` with `tags`, `mode`/`object`/`stage` with
 * `stage` or `unmerged`, and `eol` with `eol`.
 *
 * @example
 * ```typescript
 * import { lsFiles } from 'type-git/plumbing';
 *
 * // Tracked files
 * const tracked = (await lsFiles(repo)).map((entry) => entry.path);
 *
 * // Untracked files that .gitignore does not ignore
 * const untracked = await lsFiles(repo, { others: true, excludeStandard: true });
 *
 * // Unmerged entries: one per stage, with mode, object and stage
 * const conflicts = await lsFiles(repo, { unmerged: true });
 *
 * // Submodules (gitlinks) in the index
 * const gitlinks = (await lsFiles(repo, { stage: true })).filter((e) => e.mode === '160000');
 *
 * // Files committed with CRLF line endings
 * const crlf = (await lsFiles(repo, { eol: true })).filter((e) => e.eol.index === 'crlf');
 * ```
 *
 * @throws GitArgumentError for a combination Git refuses or that would change nothing (see the
 * option descriptions), before Git runs.
 * @throws GitError when Git fails, such as with `errorUnmatch` and a path that matches nothing.
 */
export function lsFiles<
  const Tags extends boolean | undefined = undefined,
  const Stage extends boolean | undefined = undefined,
  const Unmerged extends boolean | undefined = undefined,
  const Eol extends boolean | undefined = undefined,
>(
  repo: WorktreeRepo,
  opts?: LsFilesOpts & { tags?: Tags; stage?: Stage; unmerged?: Unmerged; eol?: Eol } & ExecOpts,
): Promise<LsFilesEntry<Tags, StageFlag<Stage, Unmerged>, Eol>[]>;
export async function lsFiles(
  repo: WorktreeRepo,
  options?: LsFilesOpts & ExecOpts,
): Promise<LsFilesEntry[]> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  // Validate and build from one snapshot: see snapshotOptions.
  const opts = snapshotOptions(options as LsFilesOpts & ExecOpts, LS_FILES_OPTION_KEYS);
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('lsFiles', opts);
  refuseUnusedOptions(opts);
  const paths = opts?.paths === undefined ? [] : checkedPathList('lsFiles', 'paths', opts.paths);
  if (paths.length > 0) {
    // Git's parse_pathspec refuses an empty path.
    validatePathInput('lsFiles', [...paths]);
  }
  const exclude =
    opts?.exclude === undefined ? [] : checkedPathList('lsFiles', 'exclude', opts.exclude);
  if (exclude.includes('')) {
    // Git adds an empty pattern that matches nothing, so the call would filter nothing.
    throw new GitArgumentError('lsFiles: exclude patterns must not be empty.');
  }

  const args = ['ls-files', '-z'];
  const flags = opts as unknown as Record<string, unknown> | undefined;
  for (const [key, flag] of FLAGS) {
    if (flags?.[key] === true) {
      args.push(flag);
    }
  }
  for (const pattern of exclude) {
    args.push(`--exclude=${pattern}`);
  }
  if (opts?.excludeFrom !== undefined) {
    if (opts.excludeFrom === '') {
      throw new GitArgumentError('lsFiles: excludeFrom must name a file.');
    }
    args.push(`--exclude-from=${opts.excludeFrom}`);
  }
  if (opts?.withTree !== undefined) {
    if (opts.withTree === '') {
      throw new GitArgumentError(
        'lsFiles: withTree must name a tree-ish; Git cannot resolve an empty one.',
      );
    }
    args.push(`--with-tree=${opts.withTree}`);
  }
  if (paths.length > 0) {
    args.push('--', ...paths);
  }

  const result = await runner.runOrThrow(context, args, { signal: opts?.signal });
  return parseLsFiles(result.stdout, {
    tags: opts?.tags === true,
    stage: opts?.stage === true || opts?.unmerged === true,
    eol: opts?.eol === true,
  });
}

type Fields = { tags: boolean; stage: boolean; eol: boolean };
type Entry = { path: string; tag?: LsFilesTag; eol?: LsFilesEol } & Partial<LsFilesStage>;

/** Read the tag (`-t`) at the start of a record; return the rest, or undefined. */
function readTag(entry: Entry, rest: string): string | undefined {
  const tag = rest.slice(0, 1);
  if (!TAGS.has(tag) || rest[1] !== ' ') {
    return undefined;
  }
  entry.tag = tag as LsFilesTag;
  return rest.slice(2);
}

/** Read `<mode> <object> <stage>\t` (`--stage`); return the rest, or undefined. */
function readStage(entry: Entry, rest: string): string | undefined {
  const match = STAGE.exec(rest);
  if (!match) {
    return undefined;
  }
  entry.mode = match[1] as string;
  entry.object = match[2] as string;
  entry.stage = Number(match[3]) as LsFilesStage['stage'];
  return rest.slice(match[0].length);
}

/** Read `i/<eol> w/<eol> attr/<attr>\t` (`--eol`); return the rest, or undefined. */
function readEol(entry: Entry, rest: string): string | undefined {
  // The line-ending columns end with a tab and hold none; the path follows it.
  const tab = rest.indexOf('\t');
  const match = tab === -1 ? null : EOL.exec(rest.slice(0, tab));
  if (!match) {
    return undefined;
  }
  entry.eol = {
    index: match[1] as string,
    worktree: match[2] as string,
    attr: (match[3] as string).trimEnd(),
  };
  return rest.slice(tab + 1);
}

/** Parse one record, or return undefined when it does not have the expected fields. */
function parseRecord(record: string, fields: Fields): Entry | undefined {
  const entry: Entry = { path: '' };
  let rest: string | undefined = record;
  if (fields.tags) {
    rest = readTag(entry, rest);
  }
  if (rest !== undefined && fields.stage) {
    rest = readStage(entry, rest);
  }
  if (rest !== undefined && fields.eol) {
    rest = readEol(entry, rest);
  }
  if (rest === undefined || rest === '') {
    return undefined;
  }
  entry.path = rest;
  return entry;
}

/** Parse `git ls-files -z` output printed with the given fields. */
export function parseLsFiles(stdout: string, fields: Fields): LsFilesEntry[] {
  const records = stdout.split('\0');
  // Each record ends with NUL, so the last piece is empty.
  records.pop();
  return records.map((record) => {
    const entry = parseRecord(record, fields);
    if (!entry) {
      throw new GitError(
        'ParseError',
        `git ls-files printed an unknown record: ${JSON.stringify(record)}`,
        { stdout },
      );
    }
    return entry as LsFilesEntry;
  });
}
