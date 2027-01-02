import type { NewBranchName, NonEmptyRevision } from '../core/literal-values.js';
import { checkedNewBranchName, checkedRevision } from '../core/operands.js';
import { validateOptions, validatePathInput } from '../core/option-rules.js';
import type {
  StashApplyLabelOpts,
  StashApplyOpts,
  StashBranchOpts,
  StashCreateOpts,
  StashDropResult,
  StashEntry,
  StashPushOpts,
  StashPushResult,
  StashShowEntry,
  StashShowOpts,
  StashStoreOpts,
  WorktreeRepo,
} from '../core/repo.js';
import {
  type ExecOpts,
  GitArgumentError,
  GitError,
  type PathspecStdinOpts,
} from '../core/types.js';
import { withoutStaleAlternates } from '../internal/git-stderr.js';
import { pathText, plainText } from '../internal/path-bytes.js';
import { lfsModeEnv, repoStateOf, withoutCallEnv } from '../internal/repo-state.js';
import { parseRecords } from '../parsers/index.js';
import { untranslatedTextDomainDir } from '../runner/cli-runner.js';
import { checkedPathList, pathspecStdin } from './shared.js';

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
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  const result = await runner.runOrThrow(
    context,
    ['stash', 'list', '-z', '--format=%gd%x00%H%x00%gs'],
    withoutCallEnv(opts),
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

/** The first line `git stash push` prints when it saved an entry (builtin/stash.c). */
const STASH_SAVED = 'Saved working directory and index state ';
/** The line `git stash push` prints when there is nothing to save, with exit code 0. */
const STASH_NOTHING = 'No local changes to save';

/**
 * Push changes to stash, and report whether Git saved an entry.
 *
 * Wraps: `git stash push`
 *
 * @remarks
 * Git exits with 0 when there are no local changes to save and leaves the stash as it was, so
 * check `saved` before popping or dropping `stash@{0}`:
 *
 * ```ts
 * const { saved } = await stashPush(repo);
 * // ... work on a clean tree ...
 * if (saved) await stashPop(repo);
 * ```
 *
 * `saved` is read from Git's untranslated message, and is `undefined` when Git printed neither
 * message (with `quiet`, or other output): an entry may have been saved, so do not read it as
 * `false`; compare `stashList()` before and after the push instead. Git saves the entry before it cleans the work tree with
 * other commands; when one of those fails, the call throws although the entry exists, and
 * `GitError.stashSaved()` on the error says so, except with `quiet`, where Git prints nothing to
 * read and it is `false` either way.
 */
export async function stashPush(
  repo: WorktreeRepo,
  opts?: StashPushOpts & PathspecStdinOpts & ExecOpts,
): Promise<StashPushResult> {
  const { runner: repoRunner, context, literalPathspecs } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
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

  // A string spread into argv would become one path per character, such as `.` for every file.
  const paths = opts?.paths === undefined ? [] : checkedPathList('stashPush', 'paths', opts.paths);
  if (paths.length > 0) {
    // Every listed path reaches parse_pathspec, which refuses an empty one.
    validatePathInput('stashPush', [...paths], opts);
    // With GIT_LITERAL_PATHSPECS, `git stash push` run in a subdirectory resolves the paths it
    // hands to its own commands from the top level instead. `:(literal)` keeps the paths literal
    // without that setting, which is turned off below.
    args.push('--', ...(literalPathspecs ? paths.map((path) => `:(literal)${path}`) : paths));
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    stdin: pathspecStdin('stashPush', opts),
    env: {
      // `saved` is read from the message.
      GIT_TEXTDOMAINDIR: untranslatedTextDomainDir(),
      // `git stash push` also hands `:/` to its own `clean` and `checkout`, which the setting
      // would read as a file named `:/`.
      ...(literalPathspecs ? { GIT_LITERAL_PATHSPECS: '0' } : {}),
    },
  });
  return { saved: stashPushSaved(result.stdout) };
}

function stashPushSaved(stdout: string): boolean | undefined {
  if (stdout.startsWith(STASH_SAVED)) {
    return true;
  }
  if (stdout.startsWith(STASH_NOTHING)) {
    return false;
  }
  return undefined;
}

/** `Dropped refs/stash@{0} (<oid>)`, printed last by `git stash drop` and `git stash pop`. */
const STASH_DROPPED = /^Dropped \S+ \(([0-9a-f]{40}|[0-9a-f]{64})\)$/gm;

function stashDropped(stdout: string): StashDropResult {
  const dropped = [...stdout.matchAll(STASH_DROPPED)].at(-1);
  return { dropped: dropped?.[1] };
}

/**
 * Pop stash entry, and report the object ID of the entry Git dropped.
 *
 * Wraps: `git stash pop`
 *
 * @remarks
 * When the entry does not apply cleanly Git keeps it and exits with 1, which throws. `dropped` is
 * read from Git's untranslated `Dropped ...` line.
 */
export async function stashPop(
  repo: WorktreeRepo,
  opts?: StashApplyOpts & ExecOpts,
): Promise<StashDropResult> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  const args = ['stash', 'pop'];

  if (opts?.reinstateIndex) {
    args.push('--index');
  }

  if (opts?.index !== undefined) {
    args.push(stashEntry(opts.index, 'stashPop'));
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    env: { GIT_TEXTDOMAINDIR: untranslatedTextDomainDir() },
  });
  return stashDropped(result.stdout);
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
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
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
 * Drop a stash entry, and report the object ID of the entry Git dropped.
 *
 * Wraps: `git stash drop`
 *
 * @remarks
 * Until it is garbage-collected, the dropped commit can be stored again with
 * `stashStore(repo, dropped)`. `dropped` is read from Git's untranslated `Dropped ...` line.
 */
export async function stashDrop(
  repo: WorktreeRepo,
  index?: number,
  opts?: ExecOpts,
): Promise<StashDropResult> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  const args = ['stash', 'drop'];

  if (index !== undefined) {
    args.push(stashEntry(index, 'stashDrop'));
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    env: { GIT_TEXTDOMAINDIR: untranslatedTextDomainDir() },
  });
  return stashDropped(result.stdout);
}

/**
 * Clear all stash entries
 *
 * Wraps: `git stash clear`
 */
export async function stashClear(repo: WorktreeRepo, opts?: ExecOpts): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  await runner.runOrThrow(context, ['stash', 'clear'], {
    signal: opts?.signal,
  });
}

const RAW = /^:(\d{6}) (\d{6}) ([0-9a-f]+) ([0-9a-f]+) ([ADMRT])(\d*)$/;
const NUMSTAT = /^(\d+|-)\t(\d+|-)\t/;

/** Parse `git stash show --raw --numstat -z` output: every raw record, then every numstat one. */
export function parseStashShow(stdout: string): StashShowEntry[] {
  const fail = (message: string): never => {
    throw new GitError('ParseError', `stashShow: ${plainText(message)}`, {
      stdout: plainText(stdout),
    });
  };
  const words = stdout.split('\0');
  if (words.pop() !== '') {
    fail('output does not end with NUL');
  }
  const entries: StashShowEntry[] = [];
  let i = 0;
  while (i < words.length && (words[i] as string).startsWith(':')) {
    const raw = RAW.exec(words[i] as string) ?? fail(`unexpected raw record ${words[i]}`);
    const status = raw[5] as StashShowEntry['status'];
    const renamed = status === 'R';
    const first = words[i + 1];
    const second = renamed ? words[i + 2] : first;
    if (first === undefined || second === undefined) {
      fail('missing path');
    }
    entries.push({
      path: second as string,
      ...(renamed ? { oldPath: first as string, similarity: Number(raw[6]) } : {}),
      status,
      oldMode: raw[1] as string,
      newMode: raw[2] as string,
      oldObject: raw[3] as string,
      newObject: raw[4] as string,
      binary: false,
    });
    i += renamed ? 3 : 2;
  }
  for (const entry of entries) {
    const word = words[i] ?? fail(`missing line counts for ${entry.path}`);
    const counts = NUMSTAT.exec(word) ?? fail(`unexpected line counts ${word}`);
    const rest = word.slice(counts[0].length);
    // A rename gives an empty path here, then the old and new paths as two more words.
    const path = rest === '' ? words[i + 2] : rest;
    const oldPath = rest === '' ? words[i + 1] : undefined;
    if (path !== entry.path || oldPath !== entry.oldPath) {
      fail(`line counts for ${String(path)} do not follow the file list`);
    }
    if (counts[1] === '-') {
      entry.binary = true;
    } else {
      entry.additions = Number(counts[1]);
      entry.deletions = Number(counts[2]);
    }
    i += rest === '' ? 3 : 1;
  }
  if (i !== words.length) {
    fail('unexpected trailing output');
  }
  for (const entry of entries) {
    entry.path = pathText(entry.path);
    if (entry.oldPath !== undefined) {
      entry.oldPath = pathText(entry.oldPath);
    }
  }
  return entries;
}

/**
 * List the files a stash entry changes, with their status, modes, blobs and line counts
 *
 * Wraps: `git -c stash.showIncludeUntracked=false -c diff.relative=false stash show --raw
 * --numstat -z --no-abbrev --ignore-submodules=none -M[<n>%]|--no-renames
 * [--include-untracked|--only-untracked] [stash@{<index>}]`
 *
 * Like `git stash show`, this compares the commit the entry was made on with the working tree
 * state it saved; changes that were only staged in the index are not listed.
 *
 * Paths are from the top of the working tree. `stash.showIncludeUntracked`, `diff.relative`,
 * `diff.renames`, `diff.ignoreSubmodules` and `submodule.<name>.ignore` are overridden. Other
 * settings still apply: `diff.orderFile` changes the order, `diff.renameLimit` can turn rename
 * detection off for large entries, `diff.algorithm` can change the line counts, and attributes
 * and `core.bigFileThreshold` decide which files are binary.
 *
 * @example
 * ```ts
 * for (const file of await stashShow(repo, { index: 0 })) {
 *   console.log(file.status, file.path, file.additions, file.deletions);
 * }
 * ```
 */
export async function stashShow(
  repo: WorktreeRepo,
  opts?: StashShowOpts & ExecOpts,
): Promise<StashShowEntry[]> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('stashShow', opts);
  const args = [
    '-c',
    'stash.showIncludeUntracked=false',
    '-c',
    'diff.relative=false',
    'stash',
    'show',
    '--raw',
    '--numstat',
    '-z',
    '--no-abbrev',
    '--ignore-submodules=none',
  ];
  const renames = opts?.findRenames ?? true;
  if (renames === false) {
    args.push('--no-renames');
  } else if (renames === true) {
    args.push('-M');
  } else {
    // Git reads 0% as its default score (50%), so 0 is refused rather than misread.
    if (!Number.isInteger(renames) || renames < 1 || renames > 100) {
      throw new GitArgumentError(
        `stashShow: findRenames must be a boolean or an integer from 1 to 100 (got ${renames})`,
      );
    }
    args.push(`-M${renames}%`);
  }
  if (opts?.includeUntracked) {
    args.push('--include-untracked');
  }
  if (opts?.onlyUntracked) {
    args.push('--only-untracked');
  }
  if (opts?.index !== undefined) {
    args.push(stashEntry(opts.index, 'stashShow'));
  }
  const result = await runner.runNamesOrThrow(context, args, { signal: opts?.signal });
  try {
    return parseStashShow(result.stdout);
  } catch (error) {
    if (error instanceof GitError) {
      throw new GitError(error.kind, error.message, {
        argv: ['git', ...args],
        stdout: plainText(result.stdout),
        stderr: result.stderr,
      });
    }
    throw error;
  }
}

/**
 * Create a branch from the commit a stash entry was made on, apply the entry there and drop it
 * when it applies cleanly
 *
 * Wraps: `git stash branch <branch> [stash@{<index>}]`
 *
 * Git checks the new branch out, so the working tree changes. When the entry does not apply
 * (local changes in the way, or conflicts), Git keeps the entry and this throws, leaving the new
 * branch checked out.
 *
 * A literal `branch` that Git refuses as a branch name in every repository is a type error (see
 * `NewBranchName`).
 */
export function stashBranch<T extends string>(
  repo: WorktreeRepo,
  branch: NewBranchName<T>,
  opts?: StashBranchOpts & ExecOpts,
): Promise<void>;
export async function stashBranch(
  repo: WorktreeRepo,
  branch: string,
  opts?: StashBranchOpts & ExecOpts,
): Promise<void> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  const args = ['stash', 'branch', checkedNewBranchName('stashBranch', 'branch', branch)];
  if (opts?.index !== undefined) {
    args.push(stashEntry(opts.index, 'stashBranch'));
  }
  // It checks out the entry's base commit, so the handle's LFS mode applies.
  await runner.runOrThrow(context, args, { signal: opts?.signal, env: lfsModeEnv(state) });
}

/**
 * Make a stash commit of the local changes without storing it in the stash list or touching
 * the working tree
 *
 * Wraps: `git stash create [<message>]`
 *
 * Returns the commit's object name, or `undefined` when Git prints nothing and exits 0 (nothing
 * to stash). Untracked files are never included. Store the commit with `stashStore`.
 *
 * Any other exit throws `GitError` with Git's exit code and stderr. Git before 2.98 exits 1
 * without a message when it finds only changed file timestamps (there is nothing to stash; once
 * the index is refreshed, for example by `status`, a call answers `undefined`; Git 2.98 refreshes
 * it itself and answers `undefined` at once),
 * and Git before 2.56 also when it cannot lock the index (`index.lock` held by another
 * process), so such an error does not say which of the two happened.
 *
 * Git before 2.38 reads a message starting with `-h`, or `--help`/`--help-all`, as a request
 * for help and fails; later Git keeps any text as the message.
 */
export async function stashCreate(
  repo: WorktreeRepo,
  opts?: StashCreateOpts & ExecOpts,
): Promise<string | undefined> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  const args = ['stash', 'create'];
  if (opts?.message !== undefined) {
    // An empty message is passed on; Git then uses its default `WIP on <branch>: ...` message.
    // Git joins every word after `create` into the message and (from 2.38) parses no options
    // there, so a message starting with '-' is still a message.
    args.push(opts.message);
  }
  // Untranslated, so that the stale alternates lines are recognised and dropped below.
  const result = await runner.run(context, args, {
    signal: opts?.signal,
    env: { GIT_TEXTDOMAINDIR: untranslatedTextDomainDir() },
  });
  if (
    result.exitCode === 1 &&
    !result.aborted &&
    !result.signal &&
    result.stdout === '' &&
    withoutStaleAlternates(result.stderr).trim() === ''
  ) {
    throw new GitError(
      'NonZeroExit',
      'stashCreate: git stash create exited 1 without a message (before Git 2.98, only file ' +
        'timestamps changed; before Git 2.56, also the index could not be locked)',
      {
        argv: ['git', ...args],
        exitCode: result.exitCode,
        stdout: result.stdout,
        stderr: result.stderr,
      },
    );
  }
  runner.checkResult(context, args, result);
  const commit = result.stdout.trim();
  if (commit === '') {
    return undefined;
  }
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(commit)) {
    throw new GitError('ParseError', `stashCreate: unexpected output ${commit}`, {
      argv: ['git', ...args],
      stdout: result.stdout,
      stderr: result.stderr,
    });
  }
  return commit;
}

/**
 * Store a stash commit (such as one from `stashCreate`) as the newest stash entry
 *
 * Wraps: `git stash store [-m <message>] <commit>`
 *
 * Git 2.43 and later refuse a commit that is not shaped like a stash commit; older Git stores any
 * commit. Storing the commit that is already the newest entry adds nothing.
 */
export function stashStore<C extends string>(
  repo: WorktreeRepo,
  commit: NonEmptyRevision<C>,
  opts?: StashStoreOpts & ExecOpts,
): Promise<void>;
export async function stashStore(
  repo: WorktreeRepo,
  commit: string,
  opts?: StashStoreOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  const args = ['stash', 'store'];
  if (opts?.message !== undefined) {
    args.push('-m', opts.message);
  }
  args.push(checkedRevision('stashStore', 'commit', commit));
  await runner.runOrThrow(context, args, { signal: opts?.signal });
}
