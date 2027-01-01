import { validateOptions, validatePathInput } from '../core/option-rules.js';
import type { RmOpts, WorktreeRepo } from '../core/repo.js';
import type { ExecOpts, PathspecStdinOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { pathspecStdin } from './shared.js';

/**
 * Remove files from the working tree and from the index
 *
 * Wraps: `git rm`
 *
 * @example
 * ```typescript
 * await git.rm(repo, 'file.txt');
 * await git.rm(repo, 'dir/', { recursive: true });
 * ```
 */
export function rm(
  repo: WorktreeRepo,
  paths: [],
  opts: RmOpts & { pathspecFromFile: string } & PathspecStdinOpts & ExecOpts,
): Promise<void>;

export function rm(
  repo: WorktreeRepo,
  paths: string | string[],
  opts?: RmOpts & { pathspecFromFile?: undefined; stdin?: undefined } & ExecOpts,
): Promise<void>;

export async function rm(
  repo: WorktreeRepo,
  paths: string | string[],
  opts?: RmOpts & PathspecStdinOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('rm', opts);
  validatePathInput('rm', paths, opts);
  const args = ['rm'];

  // Existing options
  if (opts?.force) {
    args.push('--force');
  }

  if (opts?.cached) {
    args.push('--cached');
  }

  if (opts?.recursive) {
    args.push('-r');
  }

  if (opts?.dryRun) {
    args.push('--dry-run');
  }

  // New options
  if (opts?.quiet) {
    args.push('--quiet');
  }

  if (opts?.ignoreUnmatch) {
    args.push('--ignore-unmatch');
  }

  if (opts?.sparse) {
    args.push('--sparse');
  }

  if (opts?.pathspecFromFile !== undefined) {
    args.push(`--pathspec-from-file=${opts.pathspecFromFile}`);
    if (opts.pathspecFileNul) {
      args.push('--pathspec-file-nul');
    }
  }

  const pathList = Array.isArray(paths) ? paths : [paths];
  args.push('--', ...pathList);

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    stdin: pathspecStdin('rm', opts),
  });
}
