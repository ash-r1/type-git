import { checkedOptionChoice } from '../core/operands.js';
import type { Repo } from '../core/repo.js';
import { type ExecOpts, GitArgumentError, GitError } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';

/**
 * Run a command whose exit code is the answer: `whenZero` on exit 0, `!whenZero` on exit 1.
 * Any other exit, an abort, or a native signal throws the usual `GitError`.
 */
export async function exitCodeAnswer(
  repo: Repo,
  args: string[],
  whenZero: boolean,
  opts?: ExecOpts,
): Promise<boolean> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const result = await runner.run(context, args, { signal: opts?.signal });
  if (!(result.aborted || result.signal)) {
    if (result.exitCode === 0) {
      return whenZero;
    }
    if (result.exitCode === 1) {
      return !whenZero;
    }
  }
  runner.checkResult(context, args, result);
  // checkResult throws for every non-zero exit, abort and signal.
  throw new GitError('NonZeroExit', `Unexpected result from git ${args[0]}`, {
    exitCode: result.exitCode,
  });
}

/** Refuse a path list that is not an array of strings, or a path that holds a NUL character. */
export function checkedPathList(
  method: string,
  name: string,
  paths: readonly string[],
): readonly string[] {
  if (!Array.isArray(paths)) {
    throw new GitArgumentError(`${method}: ${name} must be an array of strings`);
  }
  // Check and return one copy, so that the check reads the same strings that reach Git.
  const copy: unknown[] = [...paths];
  if (copy.some((path) => typeof path !== 'string')) {
    throw new GitArgumentError(`${method}: ${name} must be an array of strings`);
  }
  for (const path of copy as string[]) {
    if (path.includes('\0')) {
      throw new GitArgumentError(
        `${method}: a path must not contain a NUL character (got ${JSON.stringify(path)})`,
      );
    }
  }
  return copy as string[];
}

/**
 * The standard input for `pathspecFromFile: '-'` (see `PathspecStdinOpts`): required with `-`,
 * refused otherwise, as Git reads it only then.
 */
export function pathspecStdin(
  method: string,
  opts: { pathspecFromFile?: string | undefined; stdin?: unknown } | undefined,
): string | Uint8Array | undefined {
  const stdin = opts?.stdin;
  if (opts?.pathspecFromFile === '-') {
    // A brand check, as the runner's stdin check makes, so a Uint8Array from another realm passes.
    const bytes =
      ArrayBuffer.isView(stdin) && Object.prototype.toString.call(stdin) === '[object Uint8Array]';
    if (typeof stdin !== 'string' && !bytes) {
      throw new GitArgumentError(
        `${method}: pathspecFromFile '-' reads the pathspecs from standard input, so stdin must ` +
          'hold them (a string or a Uint8Array); with no input Git would read no pathspec.',
      );
    }
    if ((stdin as string | Uint8Array).length === 0) {
      // Git reads no pathspec from empty input and then acts as if none was given: reset and
      // stash push take every path, and commit records the whole index.
      throw new GitArgumentError(
        `${method}: stdin for pathspecFromFile '-' is empty, so Git would read no pathspec and ` +
          'act on every path.',
      );
    }
    return stdin as string | Uint8Array;
  }
  if (stdin !== undefined) {
    throw new GitArgumentError(
      `${method}: stdin is read only with pathspecFromFile '-' (Git reads no standard input otherwise).`,
    );
  }
  return undefined;
}

/** The whitespace and algorithm options `diff()` and `show()` share. */
type WhitespaceOpts = {
  ignoreSpaceChange?: boolean;
  ignoreBlankLines?: boolean;
  ignoreSpaceAtEol?: boolean;
  ignoreCrAtEol?: boolean;
  diffAlgorithm?: string;
};

// Git reads the names in any letter case.
const DIFF_ALGORITHMS = ['default', 'myers', 'minimal', 'patience', 'histogram'];

/**
 * The argv of the whitespace options (`-b`, `--ignore-blank-lines`, `--ignore-space-at-eol`,
 * `--ignore-cr-at-eol`) and `--diff-algorithm`, which Git refuses for an unknown name.
 */
export function whitespaceArgs(command: string, opts: WhitespaceOpts | undefined): string[] {
  const args: string[] = [];
  if (opts?.ignoreSpaceChange) {
    args.push('-b');
  }
  if (opts?.ignoreBlankLines) {
    args.push('--ignore-blank-lines');
  }
  if (opts?.ignoreSpaceAtEol) {
    args.push('--ignore-space-at-eol');
  }
  if (opts?.ignoreCrAtEol) {
    args.push('--ignore-cr-at-eol');
  }
  const algorithm = opts?.diffAlgorithm;
  if (algorithm !== undefined) {
    checkedOptionChoice(
      command,
      'diffAlgorithm',
      algorithm,
      typeof algorithm === 'string' && DIFF_ALGORITHMS.includes(algorithm.toLowerCase()),
      "'default', 'myers', 'minimal', 'patience' or 'histogram'",
    );
    args.push(`--diff-algorithm=${algorithm}`);
  }
  return args;
}
