import { checkedOptionValue, checkedRevision } from '../core/operands.js';
import type { DescribeOpts, DescribeResult, Repo } from '../core/repo.js';
import { type ExecOpts, GitArgumentError, GitError } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';

const HEX_START = /^[0-9a-f]/;
/** A mark that could be the end of `-g<hash>` itself, such as `g1a2b` or `-3-g1a2b`. */
const HASH_LIKE = /(?:^|-)g[0-9a-f]*$/;

/** The mark Git appends for `dirty` / `broken`, or undefined when the option is off. */
function markOf(name: 'dirty' | 'broken', value: boolean | string | undefined): string | undefined {
  if (value === undefined || value === false) {
    return undefined;
  }
  if (value === true) {
    return `-${name}`;
  }
  if (
    value === '' ||
    value.includes('\n') ||
    value.includes(':') ||
    HEX_START.test(value) ||
    HASH_LIKE.test(value)
  ) {
    throw new GitArgumentError(
      `describe: ${name} must not be empty, hold a line feed or ':', start with a hexadecimal ` +
        'digit or end like -g<hash> ' +
        `(got ${JSON.stringify(value)}); the mark could not be told apart from the object name`,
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
 * Without `contains` or `abbrev: 0`, Git is asked for the long form so that the tag, the distance
 * and the object name can be read apart even when the tag name contains `-<n>-g`. When a tag
 * points at the commit and `long` is not set, Git runs a second time for `description` in the
 * form it prints without `--long`; if the working tree or the refs change between the two runs,
 * `description` can disagree with the other fields.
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
 * const { description, name, distance } = await describe(repo, undefined, { tags: true });
 * // description: 'v1.2.0-3-g1a2b3c4', name: 'v1.2.0', distance: 3
 * ```
 */
export async function describe(
  repo: Repo,
  commitish?: string,
  opts?: DescribeOpts & ExecOpts,
): Promise<DescribeResult> {
  const { runner, context } = repoStateOf(repo);
  const dirtyMark = markOf('dirty', opts?.dirty) ?? (opts?.broken ? '-dirty' : undefined);
  const brokenMark = markOf('broken', opts?.broken);
  const describesWorktree = opts?.dirty !== undefined && opts.dirty !== false;
  if ((describesWorktree || brokenMark !== undefined) && commitish !== undefined) {
    throw new GitArgumentError(
      'describe: dirty and broken describe the working tree and cannot be combined with a commit',
    );
  }
  if (
    dirtyMark !== undefined &&
    brokenMark !== undefined &&
    (dirtyMark.endsWith(brokenMark) || brokenMark.endsWith(dirtyMark))
  ) {
    throw new GitArgumentError(
      'describe: the dirty and broken marks must not end with each other; the state could not be read',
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
  if (opts?.abbrev === 0 && (opts.long || describesWorktree || brokenMark !== undefined)) {
    // With abbrev 0 a mark could not be told apart from the end of a tag name.
    throw new GitArgumentError('describe: abbrev 0 cannot be combined with long, dirty or broken');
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
  const parsed = !opts?.contains && opts?.abbrev !== 0;
  if (parsed) {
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
  // A blob path is printed as is and may hold a newline; ref names and object names hold none.
  const descriptionEnd = output.indexOf(':');
  if (
    output === '' ||
    output.slice(0, descriptionEnd < 0 ? undefined : descriptionEnd).includes('\n')
  ) {
    fail();
  }
  if (!parsed) {
    if (opts?.contains) {
      // A name-rev expression such as `v1.0~2`.
      return { description: output };
    }
    // `abbrev: 0` prints the tag alone (`<tag>:<path>` for a blob). Git forces the long form
    // for a tag known under another name, but a tag can also be named like the long form, so
    // such output is not read apart; an `always` object name could not be told apart from a tag
    // name either.
    const colon = output.indexOf(':');
    const located = colon < 0 ? {} : { path: output.slice(colon + 1) };
    const tag = colon < 0 ? output : output.slice(0, colon);
    if (/-\d+-g(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(tag)) {
      return { description: output, ...located };
    }
    return opts?.always
      ? { description: output, ...located }
      : { description: output, name: tag, ...located };
  }

  // A blob is described as `<commit description>:<path>`; ref names and object names hold no `:`.
  const colon = output.indexOf(':');
  const path = colon < 0 ? undefined : output.slice(colon + 1);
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
  const located = path === undefined ? {} : { path };

  const described = /^(.+)-(\d+)-g([0-9a-f]+)$/.exec(rest);
  if (described) {
    const name = described[1] as string;
    const distance = Number(described[2]);
    const commit = described[3] as string;
    let description = output;
    if (distance === 0 && !opts?.long) {
      // Git prints the tag alone here, except for a tag known under another name, where it keeps
      // the long form: ask Git for the description as it prints it without --long.
      const plain = await runner.runOrThrow(
        context,
        args.filter((arg) => arg !== '--long'),
        { signal: opts?.signal },
      );
      description = plain.stdout.replace(/\n$/, '');
    }
    return { description, name, distance, commit, ...located, ...state };
  }
  if (opts?.always && /^[0-9a-f]+$/.test(rest)) {
    return { description: output, commit: rest, ...located, ...state };
  }
  return fail();
}
