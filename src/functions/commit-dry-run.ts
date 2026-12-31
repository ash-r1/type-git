import { checkedOptionChoice } from '../core/operands.js';
import { validateInput, validateOptions, validatePathInput } from '../core/option-rules.js';
import type {
  CommitDryRunOpts,
  CommitDryRunResult,
  StatusCode,
  StatusEntry,
  WorktreeRepo,
} from '../core/repo.js';
import { type ExecOpts, GitError, type PathspecStdinOpts } from '../core/types.js';
import { pathText, plainText } from '../internal/path-bytes.js';
import { repoStateOf } from '../internal/repo-state.js';
import { parseRecords } from '../parsers/index.js';
import { untranslatedTextDomainDir } from '../runner/cli-runner.js';
import { checkedPathList, pathspecStdin } from './shared.js';

const UNTRACKED_FILES_MODES: readonly string[] = ['no', 'normal', 'all'];

/**
 * Show what `git commit` would record, without committing
 *
 * Wraps: `git commit --dry-run --porcelain -z [...]` (once)
 *
 * Resolves with `committable` (Git's exit code: 0 when there is something to commit, 1 when
 * there is nothing) and the paths Git lists for the commit. Unmerged paths (`index` and `workdir`
 * of `UU`, `AA`, `DD`, `AU`, `UA`, `DU` or `UD`: both added or both deleted show no `U`) do not
 * count as something to commit, but another staged change still makes `committable` `true`
 * although `commit()` would refuse them. A failure that Git reports on an `error:` or
 * `fatal:` line, such as a path that matches no file, throws `GitError`; Git's messages are kept
 * untranslated for this, whatever `localizedMessages` says. Hooks do not run and no message is
 * needed.
 *
 * @example
 * ```typescript
 * const { committable, entries } = await git.commitDryRun(repo, { all: true });
 * ```
 */
export async function commitDryRun(
  repo: WorktreeRepo,
  opts?: CommitDryRunOpts & PathspecStdinOpts & ExecOpts,
): Promise<CommitDryRunResult> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('commitDryRun', opts);
  validateInput('commitPaths', { ...opts }, 'commitDryRun');
  const args = ['commit', '--dry-run', '--porcelain', '-z'];

  if (opts?.all) {
    args.push('--all');
  }
  if (opts?.amend) {
    args.push('--amend');
  }
  if (opts?.include) {
    args.push('--include');
  }
  if (opts?.only) {
    args.push('--only');
  }
  checkedOptionChoice(
    'commitDryRun',
    'untrackedFiles',
    opts?.untrackedFiles,
    opts?.untrackedFiles === undefined || UNTRACKED_FILES_MODES.includes(opts.untrackedFiles),
    "'no', 'normal' or 'all'",
  );
  if (opts?.untrackedFiles !== undefined) {
    args.push(`--untracked-files=${opts.untrackedFiles}`);
  }
  if (opts?.pathspecFromFile !== undefined) {
    args.push(`--pathspec-from-file=${opts.pathspecFromFile}`);
    if (opts.pathspecFileNul) {
      args.push('--pathspec-file-nul');
    }
  }
  const paths =
    opts?.paths === undefined ? [] : checkedPathList('commitDryRun', 'paths', opts.paths);
  if (paths.length > 0) {
    validatePathInput('commitDryRun', [...paths], opts);
    args.push('--', ...paths);
  }

  // Error lines are recognised by their untranslated prefix.
  const result = await runner.runNames(context, args, {
    signal: opts?.signal,
    stdin: pathspecStdin('commitDryRun', opts),
    env: { GIT_TEXTDOMAINDIR: untranslatedTextDomainDir() },
  });
  // Exit 1 is Git's "nothing to commit" answer, but Git also exits 1 after an error line, such
  // as a pathspec that matches nothing.
  const refused = result.exitCode === 1 && /^(?:error|fatal): /m.test(result.stderr);
  if (result.aborted || refused || (result.exitCode !== 0 && result.exitCode !== 1)) {
    runner.checkResult(context, args, { ...result, stdout: plainText(result.stdout) });
  }
  return {
    committable: result.exitCode === 0,
    entries: parseShortStatus(result.stdout, args),
  };
}

/** Parse `--porcelain -z` (short format, version 1) records into status entries. */
function parseShortStatus(stdout: string, args: string[]): StatusEntry[] {
  const records = parseRecords(stdout);
  const entries: StatusEntry[] = [];
  for (let i = 0; i < records.length; i++) {
    const record = records[i] as string;
    if (record.length < 4 || record[2] !== ' ') {
      throw new GitError(
        'ParseError',
        `commitDryRun: unexpected status record ${JSON.stringify(record)}`,
        { argv: ['git', ...args] },
      );
    }
    const code = (c: string): StatusCode => (c === ' ' ? '.' : (c as StatusCode));
    const index = code(record[0] as string);
    const workdir = code(record[1] as string);
    const path = pathText(record.slice(3));
    if (index === 'R' || index === 'C') {
      // A rename or copy is followed by its source path in a record of its own.
      i++;
      entries.push({ path, index, workdir, originalPath: pathText(records[i] ?? '') });
    } else {
      entries.push({ path, index, workdir });
    }
  }
  return entries;
}
