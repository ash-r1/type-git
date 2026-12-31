import { checkedOptionChoice } from '../core/operands.js';
import type { DiffEntry, LogFilesEntry, LogFilesOpts, Repo } from '../core/repo.js';
import { type ExecOpts, GitError } from '../core/types.js';
import { pathText, plainText } from '../internal/path-bytes.js';
import { repoStateOf } from '../internal/repo-state.js';
import { parseGitLogWithExtras, parseRecords } from '../parsers/index.js';
import { commitOf, logInvocation } from './log.js';

const STATUS = /^[AMDRTCUX][0-9]*$/;

/**
 * Commits with the files each one changed
 *
 * Wraps: `git -c diff.relative=false -c log.diffMerges=first-parent log -z --name-status --root
 * [-m] [...]` (one call). It takes the options of `log()` and returns each commit with `files`,
 * the paths it changed as `diff(repo, '<commit>^!', { nameStatus: true })` lists them; a root
 * commit lists every file it adds, whatever `log.showRoot` says.
 *
 * - A merge commit has no files, as `git log --name-status` shows it, unless `firstParent` is
 *   given: then its files are the difference from its first parent (`-m --first-parent`).
 * - Renames follow `diff()`: `detectRenames` passes `-M` (or `-M<n>`), `'no'` passes
 *   `--no-renames`, and without it `diff.renames` decides (on by default).
 * - `diffFilter`, `paths`, `pickaxe` and `pickaxeGrep` limit the files as well as the commits; with
 *   `pickaxe` or `pickaxeGrep`, `pickaxeAll` keeps every file of a matching commit.
 * - Paths are from the top of the working tree, whatever `diff.relative` says. A name that is not
 *   valid UTF-8 comes back in Git's quoted form (`"caf\\351.txt"`), as `diff()` returns it.
 *
 * @example
 * ```typescript
 * for (const commit of await git.logFiles(repo, { maxCount: 10 })) {
 *   console.log(commit.subject, commit.files.map((file) => file.path));
 * }
 * ```
 */
export async function logFiles(
  repo: Repo,
  opts?: LogFilesOpts & ExecOpts,
): Promise<LogFilesEntry[]> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  // Read directly, not spread: a spread copy drops getters and inherited options.
  const detectRenames = opts?.detectRenames;
  checkedOptionChoice(
    'logFiles',
    'detectRenames',
    detectRenames,
    typeof detectRenames === 'boolean' ||
      (typeof detectRenames === 'string' && detectRenames !== ''),
    "a boolean, 'no' or a similarity such as '50%'",
  );
  // --root: log.showRoot=false would list no files for the root commit.
  const output = ['--name-status', '--root'];
  if (detectRenames === true) {
    output.push('-M');
  } else if (detectRenames === 'no') {
    output.push('--no-renames');
  } else if (typeof detectRenames === 'string') {
    output.push(`-M${detectRenames}`);
  }
  // -m makes Git list a merge's files. With --first-parent, newer Git (2.42 and 2.56 checked) reads
  // log.diffMerges for -m, and a combined setting would list a merge's files as a combined diff;
  // log.diffMerges=first-parent keeps them the difference from the first parent. Git 2.25 and 2.31
  // show that difference without the setting.
  if (opts?.firstParent) {
    output.push('-m');
  }
  const { args, decorate, source } = logInvocation(opts, output, 'logFiles');
  // File names are read as bytes, so a name that is not valid UTF-8 comes back quoted as
  // `diff()` returns it; the commit fields read as text.
  const result = await runner.runNamesOrThrow(
    context,
    ['-c', 'diff.relative=false', '-c', 'log.diffMerges=first-parent', ...args],
    { signal: opts?.signal },
  );
  return parseLogFiles(result.stdout, 11 + Number(decorate) + Number(source)).map(
    ({ fields, files }) => {
      const text = fields.map(plainText);
      const [parsed] = parseGitLogWithExtras(`${text.join('\0')}\0`, text.length - 11);
      return { ...commitOf(parsed!.commit, parsed!.extras, decorate, source), files };
    },
  );
}

/**
 * Split `git log -z --name-status` output into each commit's format fields and its files. A
 * commit with files has a line feed, then `<status>\0<path>\0` (two paths for a rename or copy)
 * per file; the next commit starts with its hash, which no status matches.
 */
function parseLogFiles(stdout: string, width: number): { fields: string[]; files: DiffEntry[] }[] {
  const records = parseRecords(stdout);
  const commits: { fields: string[]; files: DiffEntry[] }[] = [];
  let i = 0;
  while (i < records.length) {
    if (i + width > records.length) {
      throw new GitError('ParseError', 'Invalid git log field count', {
        stdout: plainText(stdout),
      });
    }
    const fields = records.slice(i, i + width);
    i += width;
    const files: DiffEntry[] = [];
    if (records[i]?.startsWith('\n')) {
      records[i] = records[i]!.slice(1);
      while (i < records.length && STATUS.test(records[i]!)) {
        const code = records[i++]!;
        const oldPath = records[i++];
        const renamed = code[0] === 'R' || code[0] === 'C';
        const path = renamed ? records[i++] : oldPath;
        if (oldPath === undefined || path === undefined) {
          throw new GitError('ParseError', 'Missing diff path', { stdout: plainText(stdout) });
        }
        files.push({
          status: code[0] as DiffEntry['status'],
          path: pathText(path),
          ...(renamed ? { oldPath: pathText(oldPath), similarity: Number(code.slice(1)) } : {}),
          ...(!renamed && code.length > 1 ? { dissimilarity: Number(code.slice(1)) } : {}),
        });
      }
    }
    commits.push({ fields, files });
  }
  return commits;
}
