import { validateOptions, validatePathInput } from '../core/option-rules.js';
import type { CleanOpts, WorktreeRepo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { decodePath, outputLines } from '../parsers/index.js';
import { untranslatedTextDomainDir } from '../runner/cli-runner.js';
import { checkedPathList } from './shared.js';

/**
 * Remove untracked files from the working tree
 *
 * Wraps: `git clean`
 *
 * Returns the removed (or, with `dryRun`, the would-be removed) paths. A name that is not valid
 * UTF-8 comes back as Git's C-quoted text, such as `"caf\\351"`; a valid name that is itself such
 * text (beginning with `"`) comes back as the same string, so the two cannot be told apart. The
 * paths are read from Git's untranslated `Removing` / `Would remove` lines, also in a context
 * with `localizedMessages: true`.
 *
 * @example
 * ```typescript
 * const removed = await git.clean(repo, { force: true, directories: true });
 * ```
 */
export async function clean(repo: WorktreeRepo, opts?: CleanOpts & ExecOpts): Promise<string[]> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('clean', opts);
  // A string spread into argv would become one path per character, such as `.` for every file.
  const paths = opts?.paths === undefined ? [] : checkedPathList('clean', 'paths', opts.paths);
  validatePathInput('clean', [...paths]);
  // core.quotePath: the bytes of a name that is not valid UTF-8 arrive quoted, not as U+FFFD.
  const args = ['-c', 'core.quotePath=true', 'clean'];

  if (opts?.force) {
    args.push('-f');
  }

  if (opts?.directories) {
    args.push('-d');
  }

  if (opts?.ignored) {
    args.push('-x');
  } else if (opts?.onlyIgnored) {
    args.push('-X');
  }

  if (opts?.dryRun) {
    args.push('-n');
  }

  // New options
  if (opts?.quiet) {
    args.push('-q');
  }

  if (opts?.exclude) {
    const excludes = Array.isArray(opts.exclude) ? opts.exclude : [opts.exclude];
    for (const pattern of excludes) {
      args.push('-e', pattern);
    }
  }

  if (paths.length > 0) {
    args.push('--', ...paths);
  }

  // The paths are read from Git's English lines, which a translation would change.
  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    env: { GIT_TEXTDOMAINDIR: untranslatedTextDomainDir() },
  });

  // Parse cleaned/would-be-cleaned paths from output
  const cleaned: string[] = [];
  // Not trimmed: a path may end in spaces.
  for (const line of outputLines(result.stdout)) {
    // Output is like "Removing file.txt" or "Would remove file.txt"
    const match = line.match(/^(?:Removing|Would remove) (.+)$/s);
    const matchedPath = match?.[1];
    if (matchedPath !== undefined) {
      // Git C-quotes a path with special characters and, with core.quotePath (set below),
      // non-ASCII ones. A name that is not valid UTF-8 keeps its quoted form, which tells such
      // names apart.
      cleaned.push(decodedOrQuoted(matchedPath));
    }
  }

  return cleaned;
}

/**
 * The decoded path, or Git's quoted text when it does not decode to valid UTF-8. A valid name that
 * is literally such quoted text returns the same string.
 */
function decodedOrQuoted(path: string): string {
  try {
    return decodePath(path, true);
  } catch (error) {
    if (error instanceof TypeError) {
      return path;
    }
    throw error;
  }
}
