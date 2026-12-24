import { validateOptions, validatePathInput } from '../core/option-rules.js';
import type {
  StashApplyLabelOpts,
  StashApplyOpts,
  StashEntry,
  StashPushOpts,
  WorktreeRepo,
} from '../core/repo.js';
import { type ExecOpts, GitArgumentError, GitError } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { parseRecords } from '../parsers/index.js';

/**
 * The `stash@{<n>}` operand for a stash entry index. Git reads digits below 100000000 as an
 * entry number and larger ones as a timestamp (object-name.c get_oid_basic), and passes any
 * other text on as a reflog date or an invalid revision. An index that is negative,
 * fractional, non-finite or that large would therefore select by date or fail, so it is
 * refused before Git runs.
 */
function stashEntry(index: number, command: string): string {
  if (!Number.isInteger(index) || index < 0 || index >= 100_000_000) {
    throw new GitArgumentError(
      `${command}: index must be an integer from 0 to 99999999 (got ${index})`,
    );
  }
  return `stash@{${index}}`;
}

/**
 * List stash entries
 *
 * Wraps: `git stash list`
 */
export async function stashList(repo: WorktreeRepo, opts?: ExecOpts): Promise<StashEntry[]> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  const result = await runner.runOrThrow(
    context,
    ['stash', 'list', '-z', '--format=%gd%x00%H%x00%gs'],
    opts,
  );
  const fields = parseRecords(result.stdout);
  if (fields.length % 3 !== 0) {
    throw new GitError('ParseError', 'Invalid stash record');
  }
  const entries: StashEntry[] = [];
  for (let i = 0; i < fields.length; i += 3) {
    const index = fields[i]?.match(/^stash@\{(\d+)\}$/)?.[1];
    if (index === undefined || !fields[i + 1]) {
      throw new GitError('ParseError', 'Invalid stash metadata');
    }
    const subject = fields[i + 2]!;
    const described = subject.match(/^(?:WIP on|On) (.*?): ([\s\S]*)$/);
    entries.push({
      index: Number(index),
      commit: fields[i + 1]!,
      message: described?.[2] ?? subject,
      ...(described ? { branch: described[1] } : {}),
    });
  }
  return entries;
}

/**
 * Push changes to stash
 *
 * Wraps: `git stash push`
 */
export async function stashPush(
  repo: WorktreeRepo,
  opts?: StashPushOpts & ExecOpts,
): Promise<void> {
  const { runner, context, literalPathspecs } = repoStateOf(repo, 'worktree');
  validateOptions('stashPush', opts);
  const args = ['stash', 'push'];

  // Existing options
  if (opts?.message) {
    args.push('-m', opts.message);
  }

  if (opts?.includeUntracked) {
    args.push('--include-untracked');
  }

  if (opts?.keepIndex !== undefined) {
    args.push(opts.keepIndex ? '--keep-index' : '--no-keep-index');
  }

  // New options
  if (opts?.staged) {
    args.push('--staged');
  }

  if (opts?.quiet) {
    args.push('--quiet');
  }

  if (opts?.all) {
    args.push('--all');
  }

  if (opts?.pathspecFromFile !== undefined) {
    // The file's entries would be read under GIT_LITERAL_PATHSPECS, which `git stash push` run in
    // a subdirectory resolves from the top level instead; pass them as `paths` there.
    if (literalPathspecs) {
      throw new GitArgumentError(
        'stashPush: pathspecFromFile cannot be used on a repository opened with literalPathspecs; ' +
          'pass the paths in paths instead',
      );
    }
    args.push(`--pathspec-from-file=${opts.pathspecFromFile}`);
    if (opts.pathspecFileNul) {
      args.push('--pathspec-file-nul');
    }
  }

  if (opts?.paths && opts.paths.length > 0) {
    // Every listed path reaches parse_pathspec, which refuses an empty one.
    validatePathInput('stashPush', opts.paths, opts);
    // With GIT_LITERAL_PATHSPECS, `git stash push` run in a subdirectory resolves the paths it
    // hands to its own commands from the top level instead. `:(literal)` keeps the paths literal
    // without that setting, which is turned off below.
    args.push(
      '--',
      ...(literalPathspecs ? opts.paths.map((path) => `:(literal)${path}`) : opts.paths),
    );
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    // `git stash push` also hands `:/` to its own `clean` and `checkout`, which the setting would
    // read as a file named `:/`.
    ...(literalPathspecs ? { env: { GIT_LITERAL_PATHSPECS: '0' } } : {}),
  });
}

/**
 * Pop stash entry
 *
 * Wraps: `git stash pop`
 */
export async function stashPop(
  repo: WorktreeRepo,
  opts?: StashApplyOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  const args = ['stash', 'pop'];

  if (opts?.reinstateIndex) {
    args.push('--index');
  }

  if (opts?.index !== undefined) {
    args.push(stashEntry(opts.index, 'stashPop'));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Apply stash entry (without removing from stash)
 *
 * Wraps: `git stash apply`
 */
export async function stashApply(
  repo: WorktreeRepo,
  opts?: StashApplyOpts & StashApplyLabelOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  const args = ['stash', 'apply'];

  if (opts?.reinstateIndex) {
    args.push('--index');
  }

  for (const [key, flag] of [
    ['labelOurs', '--label-ours'],
    ['labelTheirs', '--label-theirs'],
    ['labelBase', '--label-base'],
  ] as const) {
    const label = opts?.[key];
    if (label === undefined) {
      continue;
    }
    if (/[\r\n]/.test(label)) {
      // Git does not check this; a line break would split the conflict marker line.
      throw new GitArgumentError(`stashApply: ${key} must not contain a line break`);
    }
    args.push(`${flag}=${label}`);
  }

  if (opts?.index !== undefined) {
    args.push(stashEntry(opts.index, 'stashApply'));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Drop a stash entry
 *
 * Wraps: `git stash drop`
 */
export async function stashDrop(
  repo: WorktreeRepo,
  index?: number,
  opts?: ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  const args = ['stash', 'drop'];

  if (index !== undefined) {
    args.push(stashEntry(index, 'stashDrop'));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Clear all stash entries
 *
 * Wraps: `git stash clear`
 */
export async function stashClear(repo: WorktreeRepo, opts?: ExecOpts): Promise<void> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  await runner.runOrThrow(context, ['stash', 'clear'], {
    signal: opts?.signal,
  });
}
