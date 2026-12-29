import type { Repo, ShowRefEntry, ShowRefOpts } from '../core/repo.js';
import { type ExecOpts, GitError } from '../core/types.js';
import { reportsGitError, withoutStaleAlternates } from '../internal/git-stderr.js';
import { repoStateOf } from '../internal/repo-state.js';
import { parseLines } from '../parsers/index.js';
import { untranslatedTextDomainDir } from '../runner/cli-runner.js';
import { checkedPathList } from './shared.js';

const PEELED_SUFFIX = '^{}';
// `s`: a ref name may hold U+2028 or U+2029, which `.` does not match otherwise.
const BROKEN_REF = /^error: (.+) does not point to a valid object!$/s;

/** Whether `show-ref` with these options lists `name` (builtin/show-ref.c's filter). */
function selects(name: string, opts: ShowRefOpts | undefined): boolean {
  if (opts?.branches || opts?.tags) {
    const kept =
      (opts.branches && name.startsWith('refs/heads/')) ||
      (opts.tags && name.startsWith('refs/tags/'));
    if (!kept) {
      return false;
    }
  }
  const patterns = opts?.patterns ?? [];
  return (
    patterns.length === 0 ||
    patterns.some(
      (pattern) =>
        name.endsWith(pattern) &&
        (name.length === pattern.length || name[name.length - pattern.length - 1] === '/'),
    )
  );
}

/** Whether every stderr line reports a broken ref that these options leave out. */
function onlyUnselectedBrokenRefs(stderr: string, opts: ShowRefOpts | undefined): boolean {
  return parseLines(stderr).every((line) => {
    const name = BROKEN_REF.exec(line)?.[1];
    return name !== undefined ? !selects(name, opts) : !/^(?:error|fatal): /.test(line);
  });
}

/**
 * List refs
 *
 * Wraps: `git show-ref [--heads] [--tags] [--head] [--dereference] [--] [<pattern>...]`
 *
 * Returns the refs in Git's order (`HEAD` first, then by name), or an empty array when no ref
 * matches (Git exits with 1). A symbolic ref whose target is missing is left out. Any other
 * failure throws `GitError`, including a ref the options select that points at a missing
 * object. Git before 2.43 (such as 2.25) reports every broken ref on stderr, also ones the
 * options leave out, and lists the others; this throws only for a broken ref the options select.
 *
 * @example
 * ```typescript
 * const tags = await plumbing.showRef(repo, { tags: true, dereference: true });
 * // [{ name: 'refs/tags/v1', hash: '…', peeled: '…' }]
 * ```
 */
export async function showRef(
  repo: Repo,
  options?: ShowRefOpts & ExecOpts,
): Promise<ShowRefEntry[]> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(options?.env);
  // Read once: the stderr check after the run must judge the search that ran.
  const opts = options && {
    head: options.head,
    branches: options.branches,
    tags: options.tags,
    dereference: options.dereference,
    patterns: Array.isArray(options.patterns) ? [...options.patterns] : options.patterns,
    signal: options.signal,
  };
  const args = ['show-ref'];
  if (opts?.head) {
    args.push('--head');
  }
  // --heads rather than --branches: Git 2.46 renamed it and still accepts the old spelling.
  if (opts?.branches) {
    args.push('--heads');
  }
  if (opts?.tags) {
    args.push('--tags');
  }
  if (opts?.dereference) {
    args.push('--dereference');
  }
  if (opts?.patterns && opts.patterns.length > 0) {
    args.push('--', ...checkedPathList('showRef', 'patterns', opts.patterns));
  }

  // Exit 1 with no output means nothing matched. Git before 2.43 reports every broken ref on
  // stderr, also ones the filters leave out; it is an error only when a broken ref would match.
  const result = await runner.run(context, args, {
    signal: opts?.signal,
    env: { GIT_TEXTDOMAINDIR: untranslatedTextDomainDir() },
  });
  // A stale alternates entry (a `--reference` clone whose reference is gone) prints error lines
  // that Git goes on past; they say nothing about the refs.
  const stderr = withoutStaleAlternates(result.stderr);
  if (
    result.exitCode === 1 &&
    !result.aborted &&
    !result.signal &&
    result.stdout === '' &&
    (!reportsGitError(stderr) || onlyUnselectedBrokenRefs(stderr, opts))
  ) {
    return [];
  }
  runner.checkResult(context, args, result);
  // Git before 2.43 exits 0 when other refs were listed; a broken ref the options select is
  // still an error, as it is on newer Git.
  if (!onlyUnselectedBrokenRefs(stderr, opts)) {
    throw new GitError('NonZeroExit', `git show-ref reported an error: ${result.stderr.trim()}`, {
      argv: ['git', ...args],
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
    });
  }

  const entries: ShowRefEntry[] = [];
  const byName = new Map<string, ShowRefEntry>();
  // Untrimmed: a ref name may end in Unicode whitespace.
  for (const line of parseLines(result.stdout, { trim: false })) {
    const space = line.indexOf(' ');
    if (space <= 0) {
      continue;
    }
    const hash = line.slice(0, space);
    const name = line.slice(space + 1);
    if (name.endsWith(PEELED_SUFFIX)) {
      const target = byName.get(name.slice(0, -PEELED_SUFFIX.length));
      if (target) {
        target.peeled = hash;
      }
      continue;
    }
    const entry: ShowRefEntry = { name, hash };
    entries.push(entry);
    byName.set(name, entry);
  }
  return entries;
}
