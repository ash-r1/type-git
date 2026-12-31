import { checkedBooleanOrNo } from '../core/operands.js';
import { validateOptions, validatePathInput } from '../core/option-rules.js';
import type { AddOpts, WorktreeRepo } from '../core/repo.js';
import type { ExecOpts, PathspecStdinOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { pathspecStdin } from './shared.js';

/**
 * Add files to the index
 *
 * Wraps: `git add`
 *
 * @example
 * ```typescript
 * await git.add(repo, ['file1.txt', 'file2.txt']);
 * await git.add(repo, '.', { all: true });
 * ```
 */
export function add(
  repo: WorktreeRepo,
  paths: [],
  opts: AddOpts & { pathspecFromFile: string } & PathspecStdinOpts & ExecOpts,
): Promise<void>;

export function add(
  repo: WorktreeRepo,
  paths: string | string[],
  opts?: AddOpts & { pathspecFromFile?: undefined; stdin?: undefined } & ExecOpts,
): Promise<void>;

export async function add(
  repo: WorktreeRepo,
  paths: string | string[],
  opts?: AddOpts & PathspecStdinOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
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

  checkedBooleanOrNo('add', 'ignoreErrors', opts?.ignoreErrors);
  if (opts?.ignoreErrors === 'no') {
    args.push('--no-ignore-errors');
  } else if (opts?.ignoreErrors) {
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
    stdin: pathspecStdin('add', opts),
  });
}
