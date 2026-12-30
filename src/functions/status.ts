import { checkedBooleanOrNo, checkedOptionValue } from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type { StatusCode, StatusOpts, StatusPorcelain, WorktreeRepo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { plainText } from '../internal/path-bytes.js';
import { repoStateOf } from '../internal/repo-state.js';
import { parseLines, parsePorcelainV2, parseRecords } from '../parsers/index.js';

/**
 * Get repository status
 *
 * Wraps: `git status`
 *
 * @example
 * ```typescript
 * const status = await git.status(repo);
 * console.log(status.entries); // Changed files
 * console.log(status.branch);  // Current branch
 * ```
 */
export async function status(
  repo: WorktreeRepo,
  opts?: StatusOpts & ExecOpts,
): Promise<StatusPorcelain> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('status', opts);
  const args = ['status', '--porcelain=v2', '-z'];

  // Verbosity options

  // Untracked files handling
  if (opts?.untracked) {
    switch (opts.untracked) {
      case 'no':
        args.push('-uno');
        break;
      case 'normal':
        args.push('-unormal');
        break;
      case 'all':
        args.push('-uall');
        break;
    }
  }

  // Add branch info
  args.push('--branch');

  // Show stash information
  checkedBooleanOrNo('status', 'showStash', opts?.showStash);
  if (opts?.showStash === 'no') {
    args.push('--no-show-stash');
  } else if (opts?.showStash) {
    args.push('--show-stash');
  }

  // Ahead/behind tracking
  if (opts?.aheadBehind === false) {
    args.push('--no-ahead-behind');
  }

  // Ignored files handling
  if (opts?.ignored) {
    switch (opts.ignored) {
      case 'traditional':
        args.push('--ignored=traditional');
        break;
      case 'no':
        args.push('--ignored=no');
        break;
      case 'matching':
        args.push('--ignored=matching');
        break;
    }
  }

  // Submodule handling
  if (opts?.ignoreSubmodules !== undefined) {
    args.push(
      `--ignore-submodules=${checkedOptionValue('status', 'ignoreSubmodules', opts.ignoreSubmodules)}`,
    );
  }

  // Rename detection
  if (opts?.noRenames) {
    args.push('--no-renames');
  }
  if (opts?.findRenames !== undefined) {
    if (opts.findRenames === true) {
      args.push('--find-renames');
    } else if (typeof opts.findRenames === 'number') {
      // Without '%' Git reads digits as a fraction (100 would mean 10%), so spell a percentage.
      args.push(`--find-renames=${opts.findRenames}%`);
    }
  }

  const result = await runner.runNamesOrThrow(context, args, {
    signal: opts?.signal,
  });

  return parseStatus(result.stdout);
}

function parseStatus(stdout: string): StatusPorcelain {
  // `status()` always passes --branch, so Git always writes `# branch.head`.
  const result: StatusPorcelain = {
    branch: '',
    entries: parsePorcelainV2(stdout).map((entry) => {
      if (entry.type === 'untracked' || entry.type === 'ignored') {
        const code: StatusCode = entry.type === 'untracked' ? '?' : '!';
        return { path: entry.path, index: code, workdir: code };
      }
      return {
        path: entry.path,
        index: entry.xy[0] as StatusCode,
        workdir: entry.xy[1] as StatusCode,
        ...('origPath' in entry && entry.origPath !== undefined
          ? { originalPath: entry.origPath }
          : {}),
      };
    }),
  };
  const records = stdout.includes('\0')
    ? parseRecords(stdout)
    : parseLines(stdout, { trim: false });
  for (let i = 0; i < records.length; i++) {
    const line = records[i]!;
    if (line.startsWith('2 ') && stdout.includes('\0')) {
      i++;
      continue;
    }
    if (line.startsWith('# branch.head ')) {
      result.branch = plainText(line.slice(14));
    }
    if (line.startsWith('# branch.upstream ')) {
      result.upstream = plainText(line.slice(18));
    }
    const ab = line.match(/^# branch\.ab \+(\d+) -(\d+)$/);
    if (ab) {
      result.ahead = Number(ab[1]);
      result.behind = Number(ab[2]);
    }
    if (line === '# branch.ab +? -?') {
      result.aheadBehindUnknown = true;
    }
    if (line.startsWith('# stash ')) {
      result.stash = Number(line.slice(8));
    }
  }
  return result;
}
