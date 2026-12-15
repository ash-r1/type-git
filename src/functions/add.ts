import { validateOptions, validatePathInput } from '../core/option-rules.js';
import type { AddOpts } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf, type WorktreeRepoHandle } from '../internal/repo-state.js';

export function add(
  repo: WorktreeRepoHandle,
  paths: [],
  opts: AddOpts & { pathspecFromFile: string } & ExecOpts,
): Promise<void>;

export function add(
  repo: WorktreeRepoHandle,
  paths: string | string[],
  opts?: AddOpts & { pathspecFromFile?: never } & ExecOpts,
): Promise<void>;

export async function add(
  repo: WorktreeRepoHandle,
  paths: string | string[],
  opts?: AddOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  // repo.add has no edit mode, so every emitted path reaches parse_pathspec.
  validatePathInput('add', paths, opts);
  validateOptions('add', opts);
  const args = ['add'];

  // Verbosity
  if (opts?.verbose) {
    args.push('--verbose');
  }

  // Main options
  if (opts?.all) {
    args.push('--all');
  }

  if (opts?.dryRun) {
    args.push('--dry-run');
  }

  if (opts?.update) {
    args.push('--update');
  }

  if (opts?.force) {
    args.push('--force');
  }

  // New options
  if (opts?.intentToAdd) {
    args.push('--intent-to-add');
  }

  if (opts?.renormalize) {
    args.push('--renormalize');
  }

  if (opts?.ignoreRemoval) {
    args.push('--ignore-removal');
  }

  if (opts?.refresh) {
    args.push('--refresh');
  }

  if (opts?.ignoreErrors) {
    args.push('--ignore-errors');
  }

  if (opts?.ignoreMissing) {
    args.push('--ignore-missing');
  }

  if (opts?.sparse) {
    args.push('--sparse');
  }

  if (opts?.chmod) {
    args.push(`--chmod=${opts.chmod}`);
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
