import type { ExistingBranchName } from '../../core/literal-values.js';
import { checkedBranchOperand } from '../../core/operands.js';
import type { BranchDeleteOpts, Repo } from '../../core/repo.js';
import { type ExecOpts, GitArgumentError } from '../../core/types.js';
import { EXEC_OPTION_KEYS, optionKeys, snapshotOptions } from '../../internal/options-snapshot.js';
import { repoStateOf } from '../../internal/repo-state.js';
import { outputLine } from '../../parsers/index.js';
import { branchDelete } from '../branch.js';

/** The keys of branchDelete()'s options, read once before branchDeleteEx awaits. */
const BRANCH_DELETE_OPTION_KEYS = [
  ...optionKeys<BranchDeleteOpts>({ force: true, remote: true }),
  ...EXEC_OPTION_KEYS,
];

/**
 * Delete a branch, refusing the branch HEAD points to in a bare repository
 *
 * Runs `git branch -d|-D` through `branchDelete()`. In a bare repository (without `remote`) it
 * first reads where HEAD points, with `git symbolic-ref`, `git check-ref-format --branch`,
 * `git show-ref`, `git config` and `git for-each-ref` (and `git rev-parse` on Git before 2.39),
 * and throws a `GitArgumentError` instead of deleting the branch HEAD points to: Git deletes it
 * there, usually even without `force`, and leaves HEAD unborn. In a work tree it runs Git once,
 * like `branchDelete()`, since Git itself refuses to delete the branch checked out there; with
 * `remote` too, since a remote-tracking branch is never the one HEAD points to. Use
 * `branchDelete()` to run Git once.
 *
 * @example
 * ```typescript
 * const bare = await git.openBareRepo(ctx, '/srv/repo.git');
 * await git.branchDeleteEx(bare, 'topic');
 * ```
 *
 * @throws GitArgumentError when `name` may name the branch HEAD points to in a bare repository.
 */
export function branchDeleteEx<N extends string>(
  repo: Repo,
  name: ExistingBranchName<N>,
  options?: BranchDeleteOpts & ExecOpts,
): Promise<void>;
export async function branchDeleteEx(
  repo: Repo,
  name: string,
  options?: BranchDeleteOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  // Read once: branchDelete() gets the options after awaits, and every process uses the same env.
  const opts = snapshotOptions(options, BRANCH_DELETE_OPTION_KEYS);
  const runner = repoRunner.forCall(opts?.env);
  checkedBranchOperand('branchDeleteEx', 'name', name);
  if (context.type === 'bare' && !opts?.remote) {
    const headArgs = ['symbolic-ref', '--quiet', 'HEAD'];
    const head = await runner.run(context, headArgs, { signal: opts?.signal });
    if (head.aborted) {
      runner.checkResult(context, headArgs, head);
    }
    if (head.exitCode === 0 && (await namesHeadBranch(runner, context, name, head.stdout, opts))) {
      throw new GitArgumentError(
        `branchDeleteEx: '${name}' may name the branch HEAD points to; deleting it would leave HEAD unborn`,
      );
    }
  }
  await branchDelete(repo, name, opts);
}

/**
 * Whether deleting the branch `name` in a bare repository would leave HEAD unborn. The name is
 * expanded as `git branch` expands it (`check-ref-format --branch` handles `@{-N}` and
 * `@{upstream}`); a `@{...}` name that cannot be expanded is refused, as its expansion is unknown,
 * and another name it refuses (such as `HEAD`) is used as it is.
 * The expansion is compared with every link of HEAD's symbolic-ref chain, walked one link at a time
 * with `symbolic-ref --no-recurse` (Git 2.39+). Older Git cannot read one link, so there the name
 * is refused when its own chain ends where HEAD's does, which also refuses an alias of HEAD's
 * branch that HEAD does not go through. Case folds under `core.ignorecase` (a loose ref in another
 * case is the same file there) and Unicode is composed under `core.precomposeunicode`, as Git
 * composes arguments there; both apply also when the name resolves only through the file system
 * matching a loose ref under another spelling. A missing branch is left to Git, which reports it
 * (or, for a dangling symbolic branch, deletes it; HEAD through it is unborn already).
 */
async function namesHeadBranch(
  runner: ReturnType<typeof repoStateOf>['runner'],
  context: ReturnType<typeof repoStateOf>['context'],
  name: string,
  headTarget: string,
  opts: ExecOpts | undefined,
): Promise<boolean> {
  const signal = opts?.signal;
  // An aborted run reports the abort, not a guard decision made on empty output.
  const run = async (args: string[]) => {
    const result = await runner.run(context, args, { signal });
    if (result.aborted) {
      runner.checkResult(context, args, result);
    }
    return result;
  };
  const expanded = await run(['check-ref-format', '--branch', name]);
  if (expanded.exitCode !== 0 && name.includes('@{')) {
    return true;
  }
  // check-ref-format refuses some names `git branch -d` still takes (such as "HEAD"): use them as
  // they are.
  const branch = expanded.exitCode === 0 ? outputLine(expanded.stdout) : name;
  let candidates = [`refs/heads/${branch}`];
  // A branch that does not resolve (HEAD unborn on it) is left to Git.
  const exists = await run(['show-ref', '--verify', '--quiet', candidates[0] as string]);
  if (exists.exitCode !== 0) {
    return false;
  }
  // The end of HEAD's chain is always a link, even when walking it stops early.
  let links: string[] = [outputLine(headTarget)];
  let current = 'HEAD';
  for (let depth = 0; depth < 10; depth++) {
    const link = await run(['symbolic-ref', '--quiet', '--no-recurse', current]);
    if (link.exitCode === 129) {
      // No --no-recurse: compare the end of the name's chain with the end of HEAD's.
      const end = await run([
        'rev-parse',
        '--quiet',
        '--symbolic-full-name',
        candidates[0] as string,
      ]);
      if (end.exitCode === 0 && outputLine(end.stdout) !== '') {
        candidates.push(outputLine(end.stdout));
      }
      links = [outputLine(headTarget)];
      break;
    }
    if (link.exitCode !== 0) {
      break;
    }
    current = outputLine(link.stdout);
    links.push(current);
  }
  const matches = (): boolean => candidates.some((candidate) => links.includes(candidate));
  if (matches()) {
    return true;
  }
  const config = await run([
    'config',
    '--type=bool',
    '--get-regexp',
    '^core\\.(ignorecase|precomposeunicode)$',
  ]);
  // One line per value from every scope, in order: the last one wins, as in Git.
  const values = new Map<string, string>();
  for (const line of config.stdout.split('\n')) {
    const [key, value] = line.split(' ');
    if (key && value) {
      values.set(key, value);
    }
  }
  // The name resolves although no ref has exactly that name: the file system matched a loose ref
  // in another case or Unicode form, whatever core.ignorecase says, so the names share a file.
  const listed = await run(['for-each-ref', '--format=%(refname)', candidates[0] as string]);
  // A failed listing leaves the spelling unknown: report it rather than guess either way.
  if (listed.exitCode !== 0) {
    runner.checkResult(
      context,
      ['for-each-ref', '--format=%(refname)', candidates[0] as string],
      listed,
    );
  }
  const aliased = !listed.stdout.split('\n').includes(candidates[0] as string);
  let fold = (ref: string): string => ref;
  if (aliased || values.get('core.precomposeunicode') === 'true') {
    const previous = fold;
    fold = (ref) => previous(ref).normalize('NFC');
  }
  if (aliased || values.get('core.ignorecase') === 'true') {
    const previous = fold;
    fold = (ref) => previous(ref).toLowerCase();
  }
  candidates = candidates.map(fold);
  links = links.map(fold);
  return matches();
}
