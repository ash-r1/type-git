import { checkedRevision, checkedString } from '../core/operands.js';
import type { NameRevOpts, Repo } from '../core/repo.js';
import { type ExecOpts, GitError } from '../core/types.js';
import { withoutStaleAlternates } from '../internal/git-stderr.js';
import { repoStateOf } from '../internal/repo-state.js';
import { untranslatedTextDomainDir } from '../runner/cli-runner.js';

function list(value: string | readonly string[] | undefined): readonly string[] {
  return typeof value === 'string' ? [value] : (value ?? []);
}

/**
 * Name a commit relative to a ref that reaches it, such as `main~2` or `v1.0^2~1`
 *
 * Wraps: `git name-rev --name-only --no-undefined [--tags] [--refs=<glob>]... [--exclude=<glob>]...
 * <commit-ish>`
 *
 * Returns the name as Git prints it (refs other than tags keep their kind, such as
 * `remotes/origin/main~1`), or `undefined` when no matching ref reaches the commit. An unknown
 * revision throws `GitError` (Git skips it and exits 0).
 *
 * @example
 * ```typescript
 * const name = await nameRev(repo, 'abc1234', { tags: true }); // 'v1.0~3'
 * ```
 */
export async function nameRev(
  repo: Repo,
  commitish: string,
  opts?: NameRevOpts & ExecOpts,
): Promise<string | undefined> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const args = ['name-rev', '--name-only', '--no-undefined'];
  if (opts?.tags) {
    args.push('--tags');
  }
  // An empty pattern goes to Git, which accepts it: an empty `refs` pattern matches no ref (so
  // the commit is not named and the result is undefined), an empty `exclude` pattern excludes none.
  for (const pattern of list(opts?.refs)) {
    args.push(`--refs=${checkedString('nameRev', 'refs', pattern)}`);
  }
  for (const pattern of list(opts?.exclude)) {
    args.push(`--exclude=${checkedString('nameRev', 'exclude', pattern)}`);
  }
  args.push(checkedRevision('nameRev', 'commitish', commitish));
  // `cannot describe` is read untranslated.
  const result = await runner.run(context, args, {
    signal: opts?.signal,
    env: { GIT_TEXTDOMAINDIR: untranslatedTextDomainDir() },
  });
  if (
    result.exitCode === 128 &&
    !result.aborted &&
    !result.signal &&
    result.stdout === '' &&
    // The only error line (trace lines may be around it).
    withoutStaleAlternates(result.stderr)
      .split('\n')
      .filter((line) => /^(?:error|fatal): /.test(line))
      .join('\n')
      .match(/^fatal: cannot describe '[0-9a-f]+'$/) !== null
  ) {
    return undefined;
  }
  runner.checkResult(context, args, result);
  const name = result.stdout.replace(/\n$/, '');
  if (name === '' || name.includes('\n')) {
    // An unknown revision: Git says `Could not get sha1 for <rev>. Skipping.` and exits 0.
    throw new GitError('NonZeroExit', `git name-rev named nothing: ${result.stderr.trim()}`, {
      argv: ['git', ...args],
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
    });
  }
  return name;
}
