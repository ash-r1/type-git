import { checkedOptionValue, checkedRevision } from '../core/operands.js';
import type {
  BlameCommit,
  BlameIdentity,
  BlameLine,
  BlameOpts,
  BlameResult,
  Repo,
} from '../core/repo.js';
import { type ExecOpts, GitArgumentError, GitError } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { decodePath } from '../parsers/index.js';

function list(value: string | readonly string[] | undefined): readonly string[] {
  return typeof value === 'string' ? [value] : (value ?? []);
}

function blameArgs(path: string, opts: BlameOpts | undefined): string[] {
  // The marks are forced on so that the result does not depend on the user's configuration.
  const args = [
    '-c',
    'blame.markIgnoredLines=true',
    '-c',
    'blame.markUnblamableLines=true',
    // A file name that is not valid UTF-8 then arrives quoted, and keeps that form.
    '-c',
    'core.quotePath=true',
    'blame',
    '--porcelain',
    // Names and summaries come in UTF-8 whatever i18n.logOutputEncoding says.
    '--encoding=UTF-8',
  ];
  for (const range of list(opts?.lines)) {
    args.push(`-L${checkedOptionValue('blame', 'lines', range)}`);
  }
  for (const rev of list(opts?.ignoreRev)) {
    args.push(`--ignore-rev=${checkedOptionValue('blame', 'ignoreRev', rev)}`);
  }
  if (opts?.ignoreRevsFile === false) {
    args.push('--no-ignore-revs-file');
  } else {
    for (const file of list(opts?.ignoreRevsFile)) {
      args.push(`--ignore-revs-file=${checkedOptionValue('blame', 'ignoreRevsFile', file)}`);
    }
  }
  const moves = opts?.detectMoves;
  if (moves !== undefined && moves !== false) {
    if (moves !== true && (!Number.isInteger(moves) || moves < 0 || moves >= 2 ** 31)) {
      throw new GitArgumentError(
        `blame: detectMoves must be true or an integer from 0 to 2147483647 (got ${moves})`,
      );
    }
    args.push(moves === true ? '-M' : `-M${moves}`);
  }
  const copies = opts?.detectCopies;
  if (copies !== undefined && copies !== false) {
    const level = copies === true ? 1 : copies;
    if (level !== 1 && level !== 2 && level !== 3) {
      throw new GitArgumentError(`blame: detectCopies must be true, 1, 2 or 3 (got ${copies})`);
    }
    for (let i = 0; i < level; i++) {
      args.push('-C');
    }
  }
  if (opts?.firstParent) {
    args.push('--first-parent');
  }
  if (opts?.ignoreWhitespace) {
    args.push('-w');
  }
  if (opts?.since !== undefined) {
    args.push(`--since=${checkedOptionValue('blame', 'since', opts.since)}`);
  }
  if (opts?.root !== undefined) {
    args.push(opts.root ? '--root' : '--no-root');
  }
  if (opts?.contents !== undefined) {
    if (opts.contents === '-') {
      throw new GitArgumentError('blame: contents must not be - (no standard input is given)');
    }
    args.push(`--contents=${checkedOptionValue('blame', 'contents', opts.contents)}`);
  }
  if (opts?.rev !== undefined) {
    args.push(checkedRevision('blame', 'rev', opts.rev));
  }
  if (path === '') {
    throw new GitArgumentError('blame: path must not be empty');
  }
  args.push('--', path);
  return args;
}

const HEADER = /^([0-9a-f]{40}|[0-9a-f]{64}) (\d+) (\d+)(?: (\d+))?$/;

type PartialCommit = Partial<Omit<BlameCommit, 'author' | 'committer'>> & {
  hash: string;
  author: Partial<BlameIdentity>;
  committer: Partial<BlameIdentity>;
  boundary: boolean;
};

/** Parse `git blame --porcelain` output. */
export function parseBlamePorcelain(stdout: string): BlameResult {
  const lines: BlameLine[] = [];
  const commits = new Map<string, PartialCommit>();
  // Git prints `filename`/`previous` once per (commit, path) origin; later groups of the same
  // commit repeat only `filename` when the path changes, so the last seen values are kept per
  // commit and `previous` is looked up by commit and path.
  const groupPath = new Map<string, string>();
  const previousOf = new Map<string, { hash: string; path: string } | undefined>();
  const input = stdout.split('\n');
  if (input[input.length - 1] === '') {
    input.pop();
  }
  const fail = (message: string): never => {
    throw new GitError('ParseError', `blame: ${message}`, { stdout });
  };
  let i = 0;
  while (i < input.length) {
    const header = HEADER.exec(input[i] as string) ?? fail(`unexpected line ${input[i]}`);
    i++;
    const hash = header[1] as string;
    let commit = commits.get(hash);
    if (commit === undefined) {
      commit = { hash, author: {}, committer: {}, boundary: false };
      commits.set(hash, commit);
    }
    let path: string | undefined;
    let previous: { hash: string; path: string } | undefined;
    let sawPrevious = false;
    let ignored = false;
    let unblamable = false;
    while (i < input.length && !(input[i] as string).startsWith('\t')) {
      const line = input[i] as string;
      i++;
      const space = line.indexOf(' ');
      const key = space < 0 ? line : line.slice(0, space);
      const value = space < 0 ? '' : line.slice(space + 1);
      const person = key.startsWith('author') ? commit.author : commit.committer;
      switch (key) {
        case 'author':
        case 'committer':
          person.name = value;
          break;
        case 'author-mail':
        case 'committer-mail':
          person.email = value.replace(/^<(.*)>$/, '$1');
          break;
        case 'author-time':
        case 'committer-time':
          person.time = Number(value);
          break;
        case 'author-tz':
        case 'committer-tz':
          person.timezone = value;
          break;
        case 'summary':
          commit.summary = value;
          break;
        case 'boundary':
          commit.boundary = true;
          break;
        case 'previous': {
          const at = value.indexOf(' ');
          if (at < 0) {
            fail(`unexpected previous line ${line}`);
          }
          previous = { hash: value.slice(0, at), path: decodePath(value.slice(at + 1)) };
          sawPrevious = true;
          break;
        }
        case 'filename':
          path = decodePath(value);
          break;
        case 'ignored':
          ignored = true;
          break;
        case 'unblamable':
          unblamable = true;
          break;
        default:
          // Headers a newer Git may add are skipped.
          break;
      }
    }
    if (i >= input.length) {
      fail('missing line content');
    }
    const named = path !== undefined;
    path ??= groupPath.get(hash);
    if (path === undefined) {
      fail(`missing filename for ${hash}`);
    }
    groupPath.set(hash, path as string);
    const origin = `${hash} ${path}`;
    if (named) {
      // A group that names its file states its `previous` (or that it has none).
      previousOf.set(origin, sawPrevious ? previous : undefined);
    }
    const line: BlameLine = {
      commit: commit as BlameCommit,
      originalLine: Number(header[2]),
      finalLine: Number(header[3]),
      path: path as string,
      ignored,
      unblamable,
      content: (input[i] as string).slice(1),
    };
    const from = previousOf.get(origin);
    if (from !== undefined) {
      line.previous = from;
    }
    lines.push(line);
    i++;
  }
  for (const commit of commits.values()) {
    for (const person of [commit.author, commit.committer]) {
      if (
        person.name === undefined ||
        person.email === undefined ||
        person.time === undefined ||
        person.timezone === undefined
      ) {
        fail(`incomplete commit ${commit.hash}`);
      }
    }
    commit.summary ??= '';
  }
  return { lines, commits: [...commits.values()] as BlameCommit[] };
}

/**
 * Show which commit last changed each line of a file
 *
 * Wraps: `git blame --porcelain [<options>] [<rev>] -- <path>`
 *
 * Git 2.98 and later also read the working tree's `.git-blame-ignore-revs` by default: when that
 * file exists the result can differ between Git versions, and Git 2.98 fails if the file names an
 * object it cannot resolve. `ignoreRevsFile: false` (`--no-ignore-revs-file`) stops that default
 * as well as `blame.ignoreRevsFile`, on every version.
 *
 * @param path - The file to blame, relative to the directory the repository handle was opened at
 *
 * @example
 * ```ts
 * const { lines } = await blame(repo, 'src/index.ts', { lines: '1,10' });
 * for (const line of lines) {
 *   console.log(line.commit.author.name, line.finalLine, line.content);
 * }
 * ```
 */
export async function blame(
  repo: Repo,
  path: string,
  opts?: BlameOpts & ExecOpts,
): Promise<BlameResult> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  // The path follows `--`, so a name starting with '-' is a path, not an option.
  const args = blameArgs(path, opts);
  const result = await runner.runOrThrow(context, args, { signal: opts?.signal });
  try {
    return parseBlamePorcelain(result.stdout);
  } catch (error) {
    if (error instanceof GitError) {
      throw new GitError(error.kind, error.message, {
        argv: ['git', ...args],
        stdout: result.stdout,
        stderr: result.stderr,
      });
    }
    throw error;
  }
}
