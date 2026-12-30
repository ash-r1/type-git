import { checkedOperand } from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type { LsTreeEntry, LsTreeOpts, Repo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { parseLsTree } from '../parsers/index.js';

/**
 * List contents of a tree object
 *
 * Wraps: `git ls-tree <tree-ish> [<path>...]`
 *
 * Lists the contents of a given tree object (commit, tag, or tree hash).
 *
 * @example
 * ```typescript
 * // List all files in HEAD
 * const entries = await plumbing.lsTree(repo, 'HEAD');
 *
 * // List files recursively with names only
 * const names = await plumbing.lsTree(repo, 'HEAD', { recursive: true, nameOnly: true });
 *
 * // List files in a specific directory
 * const entries = await plumbing.lsTree(repo, 'main', { paths: ['src/'] });
 *
 * // Get file sizes
 * const entries = await plumbing.lsTree(repo, 'HEAD', { long: true });
 * ```
 */
export function lsTree(
  repo: Repo,
  treeish: string,
  opts: LsTreeOpts & ({ nameOnly: true } | { objectOnly: true }) & ExecOpts,
): Promise<string[]>;

export function lsTree(
  repo: Repo,
  treeish: string,
  opts?: LsTreeOpts & { nameOnly?: false | undefined; objectOnly?: false | undefined } & ExecOpts,
): Promise<LsTreeEntry[]>;

export function lsTree(
  repo: Repo,
  treeish: string,
  opts?: LsTreeOpts & ExecOpts,
): Promise<LsTreeEntry[] | string[]>;

export async function lsTree(
  repo: Repo,
  treeish: string,
  opts?: LsTreeOpts & ExecOpts,
): Promise<LsTreeEntry[] | string[]> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('lsTree', opts);
  const args: string[] = ['ls-tree', '-z'];

  // Display options
  if (opts?.recursive) {
    args.push('-r');
  }

  if (opts?.treeOnly) {
    args.push('-d');
  }

  if (opts?.showTrees) {
    args.push('-t');
  }

  if (opts?.long) {
    args.push('--long');
  }

  if (opts?.fullName) {
    args.push('--full-name');
  }

  if (opts?.fullTree) {
    args.push('--full-tree');
  }

  if (opts?.abbrev !== undefined) {
    if (opts.abbrev === true) {
      args.push('--abbrev');
    } else if (typeof opts.abbrev === 'number') {
      args.push(`--abbrev=${opts.abbrev}`);
    }
  }

  // Add tree-ish (required)
  args.push(checkedOperand('lsTree', 'treeish', treeish));

  // Add optional paths
  if (opts?.paths && opts.paths.length > 0) {
    args.push('--', ...opts.paths);
  }

  const result = await runner.runNamesOrThrow(context, args, {
    signal: opts?.signal,
  });

  const entries = parseLsTree(result.stdout, { long: opts?.long });
  if (opts?.nameOnly) {
    return entries.map((entry) => entry.path);
  }
  if (opts?.objectOnly) {
    return entries.map((entry) => entry.hash);
  }
  return entries;
}
