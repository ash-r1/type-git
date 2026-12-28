import { checkedRevision } from '../core/operands.js';
import type {
  GrepFile,
  GrepFilesOpts,
  GrepLinesOpts,
  GrepMatch,
  GrepOpts,
  GrepResult,
  Repo,
} from '../core/repo.js';
import { type ExecOpts, GitArgumentError, GitError, type RawResult } from '../core/types.js';
import { reportsGitError, withoutStaleAlternates } from '../internal/git-stderr.js';
import { repoStateOf } from '../internal/repo-state.js';
import { untranslatedTextDomainDir } from '../runner/cli-runner.js';

function list(value: string | readonly string[] | undefined): readonly string[] {
  return typeof value === 'string' ? [value] : (value ?? []);
}

const PATTERN_TYPE = { basic: '-G', extended: '-E', fixed: '-F', perl: '-P' } as const;

function count(label: string, name: string, value: number, min: number): string {
  if (!Number.isInteger(value) || value < min || value >= 2 ** 31) {
    throw new GitArgumentError(
      `${label}: ${name} must be an integer from ${min} to 2147483647 (got ${value})`,
    );
  }
  return String(value);
}

function grepArgs(
  name: string,
  patterns: string | readonly string[],
  opts: GrepOpts | undefined,
  mode: string[],
): { args: string[]; revs: readonly string[] } {
  const all = list(patterns);
  if (all.length === 0) {
    throw new GitArgumentError(`${name}: at least one pattern is required`);
  }
  if (opts?.cached && opts.untracked) {
    throw new GitArgumentError(`${name}: cached and untracked cannot be used together`);
  }
  const revs = list(opts?.revs).map((rev) => checkedRevision(name, 'revs', rev));
  if (revs.length > 0 && (opts?.cached || opts?.untracked)) {
    throw new GitArgumentError(`${name}: revs cannot be used with cached or untracked`);
  }
  if (opts?.recurseSubmodules && opts.untracked) {
    throw new GitArgumentError(`${name}: recurseSubmodules and untracked cannot be used together`);
  }
  if (opts?.excludeStandard !== undefined && !opts.untracked) {
    throw new GitArgumentError(`${name}: excludeStandard needs untracked`);
  }
  const patternType = PATTERN_TYPE[opts?.patternType ?? 'basic'];
  if (patternType === undefined) {
    throw new GitArgumentError(`${name}: unknown patternType ${String(opts?.patternType)}`);
  }
  // Paths are always from the top of the tree, and color is off, whatever the configuration.
  const args = ['grep', '--null', '--no-color', '--full-name', patternType, ...mode];
  if (opts?.ignoreCase) {
    args.push('-i');
  }
  if (opts?.wordRegexp) {
    args.push('-w');
  }
  if (opts?.invertMatch) {
    args.push('-v');
  }
  if (opts?.allMatch) {
    args.push('--all-match');
  }
  if (opts?.cached) {
    args.push('--cached');
  }
  if (opts?.untracked) {
    args.push('--untracked');
  }
  if (opts?.excludeStandard !== undefined) {
    args.push(opts.excludeStandard ? '--exclude-standard' : '--no-exclude-standard');
  }
  // Sent either way, so that `submodule.recurse` does not apply.
  args.push(opts?.recurseSubmodules ? '--recurse-submodules' : '--no-recurse-submodules');
  if (opts?.maxDepth !== undefined) {
    args.push(`--max-depth=${count(name, 'maxDepth', opts.maxDepth, -1)}`);
  }
  const binary = opts?.binary ?? 'report';
  if (binary === 'skip') {
    args.push('-I');
  } else if (binary === 'text') {
    args.push('-a');
  } else if (binary !== 'report') {
    throw new GitArgumentError(`${name}: unknown binary mode ${String(binary)}`);
  }
  for (const pattern of all) {
    // `-e` takes the next argument as the pattern, even one starting with '-'.
    args.push('-e', pattern);
  }
  // Paths follow `--`, so one starting with '-' is a path, not an option.
  args.push(...revs, '--', ...list(opts?.paths));
  return { args, revs };
}

/**
 * Split `<rev>:<path>` by the longest entry of `revs` it starts with. A blob given in `revs` is
 * named alone, so it gets an empty path.
 */
function fileOf(name: string, revs: readonly string[], label = 'grep'): GrepFile {
  if (revs.includes(name)) {
    return { path: '', rev: name };
  }
  let rev: string | undefined;
  for (const candidate of revs) {
    if (name.startsWith(`${candidate}:`) && (rev === undefined || candidate.length > rev.length)) {
      rev = candidate;
    }
  }
  if (revs.length > 0 && rev === undefined) {
    throw new GitError('ParseError', `${label}: ${name} does not start with a searched revision`);
  }
  return rev === undefined ? { path: name } : { path: name.slice(rev.length + 1), rev };
}

const BINARY = /^Binary file (.*) matches$/s;

/** Parse `git grep --null -n --column` output. */
export function parseGrepOutput(
  stdout: string,
  revs: readonly string[] = [],
  binaryReports = true,
): GrepResult {
  const matches: GrepMatch[] = [];
  const binaryMatches: GrepFile[] = [];
  const fail = (message: string): never => {
    throw new GitError('ParseError', `grep: ${message}`, { stdout });
  };
  let i = 0;
  let nul = stdout.indexOf('\0');
  let afterBinaryReport = false;
  while (i < stdout.length) {
    // A record is `<name>\0<line>\0<column>\0<text>\n`; a binary file that matches is reported
    // as `Binary file <name> matches\n`, with no NUL. A name cannot hold a NUL, so a record whose
    // next newline comes before its next NUL is a binary report.
    if (nul >= 0 && nul < i) {
      nul = stdout.indexOf('\0', i);
    }
    if (binaryReports && stdout.startsWith('Binary file ', i)) {
      // Only an end before the next NUL counts, so the search stops there.
      const window = nul < 0 ? stdout : stdout.slice(0, nul);
      const binaryEnd = window.indexOf(' matches\n', i);
      if (binaryEnd >= 0) {
        const report = BINARY.exec(stdout.slice(i, binaryEnd + ' matches'.length));
        const reported = (report ?? fail('unexpected binary report'))[1] as string;
        if (reported.includes('\n')) {
          fail(`binary report for a name with a newline cannot be read: ${reported}`);
        }
        binaryMatches.push(fileOf(reported, revs));
        i = binaryEnd + ' matches\n'.length;
        afterBinaryReport = true;
        continue;
      }
    }
    if (nul < 0) {
      fail(`unexpected output ${stdout.slice(i)}`);
    }
    const lineEnd = stdout.indexOf('\0', nul + 1);
    const columnEnd = lineEnd < 0 ? -1 : stdout.indexOf('\0', lineEnd + 1);
    const textEnd = columnEnd < 0 ? -1 : stdout.indexOf('\n', columnEnd + 1);
    if (textEnd < 0) {
      fail('incomplete record');
    }
    const line = stdout.slice(nul + 1, lineEnd);
    const column = stdout.slice(lineEnd + 1, columnEnd);
    if (!(/^\d+$/.test(line) && /^\d+$/.test(column))) {
      fail(`unexpected line or column in ${stdout.slice(i, textEnd)}`);
    }
    const name = stdout.slice(i, nul);
    if (afterBinaryReport && name.includes(' matches\n')) {
      // A binary report for a name with a newline may have run into this record.
      fail(`cannot tell a binary report from a path in ${name}`);
    }
    matches.push({
      ...fileOf(name, revs),
      line: Number(line),
      column: Number(column),
      content: stdout.slice(columnEnd + 1, textEnd),
    });
    i = textEnd + 1;
    afterBinaryReport = false;
  }
  return { matches, binaryMatches };
}

function withArgv(error: unknown, args: string[], stdout: string, stderr: string): unknown {
  return error instanceof GitError
    ? new GitError(error.kind, error.message, { argv: ['git', ...args], stdout, stderr })
    : error;
}

/** Exit 1 with no output and no error on stderr: nothing matched. */
function noMatch(result: RawResult): boolean {
  return (
    result.exitCode === 1 &&
    !result.aborted &&
    !result.signal &&
    result.stdout === '' &&
    !reportsGitError(withoutStaleAlternates(result.stderr))
  );
}

/** Git could not read an object or file, so the result would be silently partial: throw. */
function throwOnReportedError(args: string[], result: RawResult): void {
  if (reportsGitError(withoutStaleAlternates(result.stderr))) {
    throw new GitError('NonZeroExit', `git grep reported an error: ${result.stderr.trim()}`, {
      argv: ['git', ...args],
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
    });
  }
}

/**
 * Search tracked files (or revisions, the index or untracked files) for lines matching patterns
 *
 * Wraps: `git grep --null --no-color --full-name -G|-E|-F|-P -n --column [<options>]
 * -e <pattern>... [<rev>...] -- [<path>...]`
 *
 * Several patterns match a line that matches any of them; Git also splits a pattern at each
 * newline. Finding nothing returns empty lists. Without `paths`, Git searches the directory the
 * repository handle was opened at. Boolean expressions (`--and`, `--not`, parentheses) and
 * context lines are left to `raw`.
 *
 * Git prints a binary file that matches as `Binary file <name> matches` with no separator, so with
 * `binary: 'report'` a path with a newline followed by such text can be misread; a report whose
 * name holds a newline throws a ParseError. With `revs`, a revision written as another revision
 * followed by `:` (`HEAD` and `HEAD:dir`) cannot be told from a path containing `:`; search such
 * revisions in separate calls.
 *
 * @example
 * ```ts
 * const { matches } = await grep(repo, 'TODO', { paths: 'src', ignoreCase: true });
 * for (const m of matches) console.log(`${m.path}:${m.line}: ${m.content}`);
 * ```
 */
export async function grep(
  repo: Repo,
  patterns: string | readonly string[],
  opts?: GrepLinesOpts & ExecOpts,
): Promise<GrepResult> {
  const mode = ['-n', '--column'];
  if (opts?.maxCount !== undefined) {
    mode.push(`--max-count=${count('grep', 'maxCount', opts.maxCount, 0)}`);
  }
  if (opts?.onlyMatching) {
    if (opts.invertMatch) {
      throw new GitArgumentError('grep: onlyMatching and invertMatch cannot be used together');
    }
    mode.push('-o');
  }
  const { args, revs } = grepArgs('grep', patterns, opts, mode);
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  // The binary file report is a translated message, so it is read untranslated.
  const result = await runner.run(context, args, {
    signal: opts?.signal,
    env: { GIT_TEXTDOMAINDIR: untranslatedTextDomainDir() },
  });
  if (noMatch(result)) {
    return { matches: [], binaryMatches: [] };
  }
  runner.checkResult(context, args, result);
  throwOnReportedError(args, result);
  try {
    return parseGrepOutput(result.stdout, revs, (opts?.binary ?? 'report') === 'report');
  } catch (error) {
    throw withArgv(error, args, result.stdout, result.stderr);
  }
}

/**
 * List the files with a line matching patterns (or, with `withoutMatch`, with none)
 *
 * Wraps: `git grep --null --no-color --full-name -G|-E|-F|-P -l|-L [<options>]
 * -e <pattern>... [<rev>...] -- [<path>...]`
 *
 * @example
 * ```ts
 * const files = await grepFiles(repo, ['FIXME', 'XXX']);
 * ```
 */
export async function grepFiles(
  repo: Repo,
  patterns: string | readonly string[],
  opts?: GrepFilesOpts & ExecOpts,
): Promise<GrepFile[]> {
  const { args, revs } = grepArgs('grepFiles', patterns, opts, [opts?.withoutMatch ? '-L' : '-l']);
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  // Error lines are recognised by their untranslated prefix.
  const result = await runner.run(context, args, {
    signal: opts?.signal,
    env: { GIT_TEXTDOMAINDIR: untranslatedTextDomainDir() },
  });
  if (noMatch(result)) {
    return [];
  }
  runner.checkResult(context, args, result);
  throwOnReportedError(args, result);
  const names = result.stdout.split('\0');
  if (names.pop() !== '') {
    throw new GitError('ParseError', 'grepFiles: output does not end with NUL', {
      argv: ['git', ...args],
      stdout: result.stdout,
      stderr: result.stderr,
    });
  }
  try {
    return names.map((name) => fileOf(name, revs, 'grepFiles'));
  } catch (error) {
    throw withArgv(error, args, result.stdout, result.stderr);
  }
}
