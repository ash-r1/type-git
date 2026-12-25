import { type ExecutionContext, GitError } from '../core/types.js';
import type { CliRunner } from '../runner/cli-runner.js';

/** What a `git lfs ls-files` call selects, as far as its paths are concerned. */
export type LfsListingScope = {
  /** The reference operand, if any. */
  ref?: string;
  /** `--all`: every reference and its history. */
  all?: boolean;
  /** `--deleted`: also objects of deleted files in the history of the reference. */
  deleted?: boolean;
};

/**
 * Run `git lfs ls-files --debug` for Git LFS releases before 3.2, which have no `--json`.
 *
 * Two differences from `--json` are handled here:
 *
 * - The debug listing writes paths raw. A path that holds a line feed can then spell out further
 *   records, so a repository could forge entries. The listing is refused instead when Git reports
 *   any path with a line feed in the selected scope.
 * - Before 3.2, `checkout` was a stat of the path relative to the current directory, not the
 *   repository root, so the listing runs from the top-level directory.
 */
/**
 * `git log` with the settings that would hide paths from the listing pinned: log.showRoot=false
 * leaves out the root commit's paths and log.diffMerges=off (Git 2.31+) a merge's own paths.
 * `--root` and the config override work on every supported Git; `--diff-merges` needs 2.31.
 */
const LOG_LISTING = ['-c', 'log.diffMerges=separate', 'log', '--root'];

export async function lfsLsFilesDebug(
  runner: CliRunner,
  context: ExecutionContext,
  args: readonly string[],
  scope: LfsListingScope,
  signal: AbortSignal | undefined,
): Promise<string> {
  const run = (where: ExecutionContext, argv: string[]) =>
    runner.runOrThrow(where, argv, signal ? { signal } : {});
  let target = context;
  if (context.type === 'worktree') {
    const top = (await run(context, ['rev-parse', '--show-toplevel'])).stdout.replace(/\r?\n$/, '');
    target = { type: 'worktree', workdir: top };
  }
  const listings: string[][] = [];
  if (scope.all || scope.deleted) {
    listings.push(
      scope.all
        ? [...LOG_LISTING, '--all', '-m', '-z', '--name-only', '--no-show-signature', '--format=']
        : [
            ...LOG_LISTING,
            '-m',
            '-z',
            '--name-only',
            '--no-show-signature',
            '--format=',
            scope.ref ?? 'HEAD',
            '--',
          ],
    );
    // Without a ref, Git LFS also lists what is staged in the index.
    if (scope.ref === undefined) {
      listings.push(['ls-files', '-z']);
    }
  } else if (scope.ref !== undefined) {
    listings.push(['ls-tree', '-r', '-z', '--name-only', scope.ref, '--']);
  } else {
    listings.push(['ls-files', '-z']);
    const head = await runner.run(target, ['rev-parse', '--verify', '-q', 'HEAD'], {
      ...(signal ? { signal } : {}),
    });
    if (head.exitCode === 0) {
      listings.push(['ls-tree', '-r', '-z', '--name-only', 'HEAD', '--']);
    }
  }
  for (const listing of listings) {
    const names = (await run(target, listing)).stdout;
    if (names.split('\0').some((name) => name.includes('\n'))) {
      throw new GitError(
        'ParseError',
        'Git LFS before 3.2 lists paths without quoting, so it cannot list a repository with a ' +
          'path that holds a line feed unambiguously; use Git LFS 3.2 or later',
        { argv: ['git', ...listing] },
      );
    }
  }
  return (await run(target, ['lfs', 'ls-files', ...args])).stdout;
}
