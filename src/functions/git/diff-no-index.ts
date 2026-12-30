import type { GitContext } from '../../core/context.js';
import type { DiffNoIndexEntry, DiffNoIndexOpts, DiffNoIndexResult } from '../../core/git.js';
import { type ExecOpts, GitArgumentError, GitError } from '../../core/types.js';
import { reportsGitError, withoutStaleAlternates } from '../../internal/git-stderr.js';
import { pathText, plainText } from '../../internal/path-bytes.js';
import { contextRunner } from '../../internal/repo-state.js';
import { isRootedPath, untranslatedTextDomainDir } from '../../runner/cli-runner.js';

const ZERO_MODE = '000000';
const windows = process.platform === 'win32';

function checkedPath(name: string, path: string): string {
  if (typeof path !== 'string' || !isRootedPath(path)) {
    // Git reads a relative path from the process's directory, which this API does not fix.
    throw new GitArgumentError(`diffNoIndex: ${name} must be an absolute path (got ${path})`);
  }
  if (path.includes('\0')) {
    throw new GitArgumentError(`diffNoIndex: ${name} must not hold a NUL byte`);
  }
  return path;
}

/** The form a root or printed path is compared in: Git may print `/` for `\` on Windows. */
function comparable(path: string): string {
  return windows ? path.replace(/\\/g, '/') : path;
}

/**
 * The root a path below it is printed with. The path is passed to Git as given (a trailing `/`
 * makes Git follow a symlink to a directory).
 */
function rootOf(path: string): string {
  // Git appends `/` only when the path does not end in one (strbuf_complete).
  const root = comparable(path);
  return root.endsWith('/') ? root : `${root}/`;
}

function relative(path: string, root: string): string {
  const printed = comparable(path);
  // A path given with a trailing `\` on Windows is printed as `<path>\/<name>`.
  return printed.startsWith(root) && printed.length > root.length
    ? path.slice(root.length).replace(windows ? /^[\\/]+/ : /^\/+/, '')
    : path;
}

/**
 * Parse the `--raw -z` records at the start of `output`; returns the entries and the offset where
 * they end (the patch, if any, follows).
 */
export function parseNoIndexRaw(
  output: string,
  roots: readonly [string, string],
): { files: DiffNoIndexEntry[]; end: number } {
  const [oldRoot, newRoot] = roots.map(rootOf) as [string, string];
  const files: DiffNoIndexEntry[] = [];
  let at = 0;
  const field = (): string => {
    const end = output.indexOf('\0', at);
    if (end < 0) {
      throw new GitError('ParseError', 'diffNoIndex: raw record is not NUL-terminated');
    }
    const value = output.slice(at, end);
    at = end + 1;
    return value;
  };
  while (output[at] === ':') {
    const meta = /^:(\d{6}) (\d{6}) [0-9a-f]+ [0-9a-f]+ ([ADMTR])(\d*)$/.exec(field());
    if (!meta) {
      throw new GitError('ParseError', 'diffNoIndex: unexpected raw record');
    }
    const [, oldMode = '', newMode = '', status = '', score = ''] = meta;
    const first = field();
    // An added file is printed below the second root, everything else below the first.
    const entry: DiffNoIndexEntry = {
      status: status as DiffNoIndexEntry['status'],
      path: pathText(relative(first, status === 'A' ? newRoot : oldRoot)),
    };
    if (status === 'R') {
      entry.oldPath = entry.path;
      entry.path = pathText(relative(field(), newRoot));
      entry.similarity = Number(score);
    }
    if (oldMode !== ZERO_MODE) {
      entry.oldMode = oldMode;
    }
    if (newMode !== ZERO_MODE) {
      entry.newMode = newMode;
    }
    files.push(entry);
  }
  return { files, end: at };
}

/**
 * Compare two files or directories outside any repository
 *
 * Wraps: `git -c diff.relative=false -c core.autocrlf=false diff --no-index
 * --raw --numstat|--patch-with-raw -z --no-abbrev --no-renames|-M[<n>%] [-U<n>] [--text]
 * -- <path> <path>`
 *
 * Both paths must be absolute. Git answers with its exit code: 1 means the sides differ, 0 that
 * they do not; Git also exits 1 when it cannot read a path, which says so on stderr and throws.
 * External diff drivers, textconv, colour and `core.autocrlf` are always off. Attributes still
 * apply, including the `.gitattributes` of a repository the process directory is in (such as
 * `eol=lf`, which can make files that differ only in line endings compare equal), as for
 * `git diff --no-index` itself.
 *
 * @example
 * ```typescript
 * const { different, files } = await diffNoIndex(git, '/tmp/before', '/tmp/after');
 * ```
 */
export async function diffNoIndex(
  ctx: GitContext,
  a: string,
  b: string,
  opts?: DiffNoIndexOpts & ExecOpts,
): Promise<DiffNoIndexResult> {
  const runner = contextRunner(ctx).forCall(opts?.env);
  const first = checkedPath('a', a);
  const second = checkedPath('b', b);
  // Read once: the output is parsed under the options the arguments were built from.
  const patch = opts?.patch === true;
  if (!patch && (opts?.context !== undefined || opts?.text)) {
    throw new GitArgumentError('diffNoIndex: context and text need patch');
  }
  const args = [
    // diff.relative would change the paths reported, and core.autocrlf would make files that
    // differ only in line endings compare equal.
    '-c',
    'diff.relative=false',
    '-c',
    'core.autocrlf=false',
    'diff',
    '--no-index',
    '--no-ext-diff',
    '--no-textconv',
    '--no-color',
    // Plain --raw never reads the files, so an unreadable one would be listed as modified;
    // --numstat reads them (and fails on an unreadable one) without printing the patch.
    ...(patch ? ['--patch-with-raw'] : ['--raw', '--numstat']),
    '-z',
    '--no-abbrev',
  ];
  const renames = opts?.findRenames;
  if (renames === undefined || renames === false) {
    args.push('--no-renames');
  } else if (renames === true) {
    args.push('-M');
  } else {
    if (!Number.isInteger(renames) || renames < 1 || renames > 100) {
      throw new GitArgumentError(
        `diffNoIndex: findRenames must be true or an integer from 1 to 100 (got ${renames})`,
      );
    }
    args.push(`-M${renames}%`);
  }
  if (opts?.context !== undefined) {
    if (!Number.isInteger(opts.context) || opts.context < 0 || opts.context >= 2 ** 31) {
      throw new GitArgumentError(
        `diffNoIndex: context must be an integer from 0 to 2147483647 (got ${opts.context})`,
      );
    }
    args.push(`-U${opts.context}`);
  }
  if (opts?.text) {
    args.push('--text');
  }
  args.push('--', first, second);

  // Error lines are recognised by their untranslated prefix.
  const named = await runner.runNames({ type: 'global' }, args, {
    signal: opts?.signal,
    env: { GIT_TEXTDOMAINDIR: untranslatedTextDomainDir() },
  });
  // File names keep their bytes through parseNoIndexRaw; everything else reads as text.
  const result = { ...named, stdout: plainText(named.stdout) };
  if (
    !(result.exitCode === 0 || result.exitCode === 1) ||
    result.aborted ||
    result.signal ||
    reportsGitError(withoutStaleAlternates(result.stderr))
  ) {
    runner.checkResult({ type: 'global' }, args, result);
    throw new GitError('NonZeroExit', `git diff --no-index failed: ${result.stderr.trim()}`, {
      argv: ['git', ...args],
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
    });
  }
  let parsed: { files: DiffNoIndexEntry[]; end: number };
  try {
    parsed = parseNoIndexRaw(named.stdout, [first, second]);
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
  const different = result.exitCode === 1;
  if (!patch) {
    return { different, files: parsed.files };
  }
  return {
    different,
    files: parsed.files,
    patch: plainText(named.stdout.slice(parsed.end).replace(/^\0/, '')),
  };
}
