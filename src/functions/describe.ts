import { checkedOptionValue, checkedRevision } from '../core/operands.js';
import type { DescribeOpts, DescribeOutput, DescribeResult, Repo } from '../core/repo.js';
import { type ExecOpts, GitArgumentError, GitError } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';

const HEX_START = /^[0-9a-f]/;
/** A mark that could be the end of `-g<hash>` itself, such as `g1a2b` or `-3-g1a2b`. */
const HASH_LIKE = /(?:^|-)g[0-9a-f]*$/;

/** The mark Git appends for `dirty` / `broken`, or undefined when the option is off. */
function markOf(
  name: 'dirty' | 'broken',
  value: boolean | string | undefined,
  long: boolean,
): string | undefined {
  if (value === undefined || value === false) {
    return undefined;
  }
  if (value === true) {
    return `-${name}`;
  }
  if (value === '' || value.includes('\n') || value.includes(':')) {
    throw new GitArgumentError(
      `describe: ${name} must not be empty or hold a line feed or ':' ` +
        `(got ${JSON.stringify(value)}); the mark could not be told apart from a blob path`,
    );
  }
  if (long && (HEX_START.test(value) || HASH_LIKE.test(value))) {
    throw new GitArgumentError(
      `describe: with long, ${name} must not start with a hexadecimal digit or end like ` +
        `-g<hash> (got ${JSON.stringify(value)}); the mark could not be told apart from the ` +
        'object name',
    );
  }
  return value;
}

function integerOption(name: string, value: number): number {
  if (!Number.isInteger(value) || value < -(2 ** 31) || value >= 2 ** 31) {
    throw new GitArgumentError(
      `describe: ${name} must be an integer from -2147483648 to 2147483647 (got ${value})`,
    );
  }
  return value;
}

function list(value: string | readonly string[] | undefined): readonly string[] {
  return typeof value === 'string' ? [value] : (value ?? []);
}

/**
 * Describe a commit by the nearest tag that reaches it, as `<tag>-<distance>-g<hash>`
 *
 * Wraps: `git describe [<commit-ish>]`
 *
 * One `git describe` runs with the options given, and `description` is what it prints. Only with
 * `long` (`--long`, which Git cannot mix with `contains` or `abbrev: 0`) is the description also
 * read apart into the tag, the distance and the object name, and the `dirty` / `broken` state:
 * in the long form these stay apart even when a tag name itself contains `-<n>-g`, while the
 * short form of a commit a tag points at is the tag alone and could not be told from one.
 *
 * @param commitish - The commit to describe, or a blob, which Git describes as
 *   `<commit description>:<path>` by the commit that first added it (`DescribeResult.path` is then
 *   set and `commit` is that commit). Without it, `HEAD` (or the working tree with `dirty` or
 *   `broken`).
 * @throws GitError when no tag can describe the commit (and `always` is not set), or with
 *   `exactMatch` when no tag points at it
 *
 * @example
 * ```ts
 * const { description } = await describe(repo, undefined, { tags: true });
 * // description: 'v1.2.0-3-g1a2b3c4' (or 'v1.2.0' when the tag points at HEAD)
 * const { name, distance } = await describe(repo, undefined, { tags: true, long: true });
 * // name: 'v1.2.0', distance: 3
 * ```
 */
export function describe(
  repo: Repo,
  commitish: string | undefined,
  opts: DescribeOpts & { long: true } & ExecOpts,
): Promise<DescribeResult>;
export function describe(
  repo: Repo,
  commitish?: string,
  opts?: DescribeOpts & { long?: false | undefined } & ExecOpts,
): Promise<DescribeOutput>;
export function describe(
  repo: Repo,
  commitish?: string,
  opts?: DescribeOpts & ExecOpts,
): Promise<DescribeOutput | DescribeResult>;
export async function describe(
  repo: Repo,
  commitish?: string,
  opts?: DescribeOpts & ExecOpts,
): Promise<DescribeOutput | DescribeResult> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const long = opts?.long === true;
  const dirtyMark = markOf('dirty', opts?.dirty, long) ?? (opts?.broken ? '-dirty' : undefined);
  const brokenMark = markOf('broken', opts?.broken, long);
  const describesWorktree = opts?.dirty !== undefined && opts.dirty !== false;
  if ((describesWorktree || brokenMark !== undefined) && commitish !== undefined) {
    throw new GitArgumentError(
      'describe: dirty and broken describe the working tree and cannot be combined with a commit',
    );
  }
  if (
    long &&
    dirtyMark !== undefined &&
    brokenMark !== undefined &&
    (dirtyMark.endsWith(brokenMark) || brokenMark.endsWith(dirtyMark))
  ) {
    throw new GitArgumentError(
      'describe: with long, the dirty and broken marks must not end with each other; the state could not be read',
    );
  }
  if (
    opts?.contains &&
    (opts.long ||
      describesWorktree ||
      brokenMark !== undefined ||
      opts.abbrev !== undefined ||
      opts.candidates !== undefined ||
      opts.exactMatch ||
      opts.firstParent ||
      opts.tags ||
      (opts.all && (list(opts.match).length > 0 || list(opts.exclude).length > 0)))
  ) {
    // Git hands --contains to name-rev and drops these, so they would not do what they say.
    throw new GitArgumentError(
      'describe: contains cannot be combined with long, dirty, broken, abbrev, candidates, ' +
        'exactMatch, firstParent or tags (Git ignores them; contains always uses lightweight ' +
        'tags), nor all with match or exclude (Git before 2.56 ignores them there)',
    );
  }
  if (opts?.abbrev === 0 && opts.long) {
    throw new GitArgumentError('describe: Git refuses abbrev 0 with long');
  }

  const args = ['describe'];
  if (opts?.all) {
    args.push('--all');
  }
  if (opts?.tags) {
    args.push('--tags');
  }
  if (opts?.contains) {
    args.push('--contains');
  }
  if (opts?.abbrev !== undefined) {
    args.push(`--abbrev=${integerOption('abbrev', opts.abbrev)}`);
  }
  if (opts?.candidates !== undefined) {
    args.push(`--candidates=${integerOption('candidates', opts.candidates)}`);
  }
  if (opts?.exactMatch) {
    args.push('--exact-match');
  }
  if (opts?.long) {
    args.push('--long');
  }
  for (const pattern of list(opts?.match)) {
    args.push(`--match=${checkedOptionValue('describe', 'match', pattern)}`);
  }
  for (const pattern of list(opts?.exclude)) {
    args.push(`--exclude=${checkedOptionValue('describe', 'exclude', pattern)}`);
  }
  if (opts?.always) {
    args.push('--always');
  }
  if (opts?.firstParent) {
    args.push('--first-parent');
  }
  if (describesWorktree) {
    args.push(`--dirty=${dirtyMark}`);
  }
  if (brokenMark !== undefined) {
    args.push(`--broken=${brokenMark}`);
  }
  if (commitish !== undefined) {
    args.push(checkedRevision('describe', 'commitish', commitish));
  }

  const result = await runner.runOrThrow(context, args, { signal: opts?.signal });
  const output = result.stdout.replace(/\n$/, '');
  const fail = (): never => {
    throw new GitError('ParseError', `describe: unexpected output ${JSON.stringify(output)}`, {
      argv: ['git', ...args],
      stdout: result.stdout,
      stderr: result.stderr,
    });
  };
  // A blob is described as `<commit description>:<path>`; ref names, object names and marks hold
  // no `:` or line feed, while the path is printed as is and may hold either.
  const colon = output.indexOf(':');
  if (output === '' || output.slice(0, colon < 0 ? undefined : colon).includes('\n')) {
    fail();
  }
  const path = colon < 0 ? undefined : output.slice(colon + 1);
  const located = path === undefined ? {} : { path };
  if (!long) {
    return { description: output, ...located };
  }
  let rest = colon < 0 ? output : output.slice(0, colon);
  const state: Pick<DescribeResult, 'dirty' | 'broken'> = {};
  if (brokenMark !== undefined && rest.endsWith(brokenMark)) {
    rest = rest.slice(0, -brokenMark.length);
    state.broken = true;
  } else if (dirtyMark !== undefined && rest.endsWith(dirtyMark)) {
    rest = rest.slice(0, -dirtyMark.length);
    state.dirty = true;
    if (brokenMark !== undefined) {
      state.broken = false;
    }
  } else {
    if (dirtyMark !== undefined) {
      state.dirty = false;
    }
    if (brokenMark !== undefined) {
      state.broken = false;
    }
  }

  const described = /^(.+)-(\d+)-g([0-9a-f]+)$/.exec(rest);
  if (described) {
    const name = described[1] as string;
    const distance = Number(described[2]);
    const commit = described[3] as string;
    return { description: output, name, distance, commit, ...located, ...state };
  }
  if (opts?.always && /^[0-9a-f]+$/.test(rest)) {
    return { description: output, commit: rest, ...located, ...state };
  }
  return fail();
}
