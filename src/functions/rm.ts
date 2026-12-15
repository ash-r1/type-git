import { validateOptions, validatePathInput } from '../core/option-rules.js';
import type { RmOpts } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf, type WorktreeRepoHandle } from '../internal/repo-state.js';

export function rm(
  repo: WorktreeRepoHandle,
  paths: [],
  opts: RmOpts & { pathspecFromFile: string } & ExecOpts,
): Promise<void>;

export function rm(
  repo: WorktreeRepoHandle,
  paths: string | string[],
  opts?: RmOpts & { pathspecFromFile?: never } & ExecOpts,
): Promise<void>;

export async function rm(
  repo: WorktreeRepoHandle,
  paths: string | string[],
  opts?: RmOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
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
  });
}
