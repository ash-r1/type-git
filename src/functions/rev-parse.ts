import { checkedOperand } from '../core/operands.js';
import {
  type ExclusiveQuery,
  validateRevParseQuery,
  validateRevParseRefOpts,
} from '../core/option-rules.js';
import type {
  Repo,
  RevParseAnyRefOpts,
  RevParseBooleanQuery,
  RevParseListQuery,
  RevParsePathOpts,
  RevParsePathQuery,
  RevParseQuietRefOpts,
  RevParseRefOpts,
} from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { checkedCInt } from '../internal/c-int.js';
import { repoStateOf } from '../internal/repo-state.js';
import { outputLine } from '../parsers/index.js';

/**
 * Whether a list query asks for the refs: `true`, or a pattern. An empty pattern is a pattern:
 * Git reads `--branches=` as `--branches` (and likewise for tags and remotes).
 */
function isListed(value: unknown): boolean {
  return value === true || typeof value === 'string';
}

/**
 * Parse revision specification and return information about the repository
 *
 * Wraps: `git rev-parse`
 *
 * This is a versatile command with multiple use cases based on the options provided:
 *
 * **Resolve ref to SHA:**
 * ```typescript
 * const sha = await plumbing.revParse(repo, 'HEAD');
 * const parentSha = await plumbing.revParse(repo, 'HEAD~1');
 * const short = await plumbing.revParse(repo, 'HEAD', { short: true });
 * const branch = await plumbing.revParse(repo, 'HEAD', { abbrevRef: true });
 *
 * // Returns undefined instead of throwing when the commit does not exist.
 * // Peel with ^{commit}: a full 40-hex SHA is otherwise echoed back without
 * // checking that the object exists.
 * const commit = await plumbing.revParse(repo, `${sha}^{commit}`, { verify: true, quiet: true });
 * ```
 *
 * **Query paths:**
 * ```typescript
 * const gitDir = await plumbing.revParse(repo, { gitDir: true });
 * const toplevel = await plumbing.revParse(repo, { showToplevel: true });
 * ```
 *
 * **Query repository state:**
 * ```typescript
 * const isShallow = await plumbing.revParse(repo, { isShallowRepository: true });
 * const isBare = await plumbing.revParse(repo, { isBareRepository: true });
 * ```
 *
 * **List refs:**
 * ```typescript
 * const allRefs = await plumbing.revParse(repo, { all: true });
 * const branches = await plumbing.revParse(repo, { branches: true });
 * const featureBranches = await plumbing.revParse(repo, { branches: 'feature/*' });
 * ```
 */
export function revParse(
  repo: Repo,
  ref: string,
  opts: RevParseQuietRefOpts & ExecOpts,
): Promise<string | undefined>;

export function revParse(
  repo: Repo,
  ref: string,
  opts?: RevParseRefOpts & ExecOpts,
): Promise<string>;

export function revParse(
  repo: Repo,
  ref: string,
  opts?: RevParseAnyRefOpts & ExecOpts,
): Promise<string | undefined>;

export function revParse(
  repo: Repo,
  opts: RevParsePathQuery & RevParsePathOpts & ExecOpts,
): Promise<string>;

export function revParse(repo: Repo, opts: RevParseBooleanQuery & ExecOpts): Promise<boolean>;

export function revParse(repo: Repo, opts: RevParseListQuery & ExecOpts): Promise<string[]>;

export function revParse(
  repo: Repo,
  opts: ExclusiveQuery<{ showObjectFormat: true | 'storage' | 'input' | 'output' }> & ExecOpts,
): Promise<string>;

export function revParse(
  repo: Repo,
  opts: ExclusiveQuery<{ showRefFormat: true }> & ExecOpts,
): Promise<string>;

export function revParse(
  repo: Repo,
  opts: ExclusiveQuery<{ localEnvVars: true }> & ExecOpts,
): Promise<string[]>;

export async function revParse(
  repo: Repo,
  refOrOpts:
    | string
    | (RevParsePathQuery & RevParsePathOpts & ExecOpts)
    | (RevParseBooleanQuery & ExecOpts)
    | (RevParseListQuery & ExecOpts)
    | (ExclusiveQuery<{ showObjectFormat: true | 'storage' | 'input' | 'output' }> & ExecOpts)
    | (ExclusiveQuery<{ showRefFormat: true }> & ExecOpts)
    | (ExclusiveQuery<{ localEnvVars: true }> & ExecOpts),
  opts?: RevParseAnyRefOpts & ExecOpts,
): Promise<string | boolean | string[] | undefined> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall((typeof refOrOpts === 'string' ? opts : refOrOpts)?.env);
  const args: string[] = ['rev-parse'];

  // Handle ref string case (first overload)
  if (typeof refOrOpts === 'string') {
    validateRevParseRefOpts(opts);
    // Add ref resolution options
    if (opts?.verify) {
      args.push('--verify');
    }
    if (opts?.short !== undefined) {
      if (typeof opts.short === 'number') {
        args.push(`--short=${checkedCInt('revParse', 'short', opts.short)}`);
      } else if (opts.short) {
        args.push('--short');
      }
    }
    if (opts?.abbrevRef !== undefined) {
      if (opts.abbrevRef === 'strict') {
        args.push('--abbrev-ref=strict');
      } else if (opts.abbrevRef === 'loose') {
        args.push('--abbrev-ref=loose');
      } else if (opts.abbrevRef) {
        args.push('--abbrev-ref');
      }
    }
    if (opts?.symbolic) {
      args.push('--symbolic');
    }
    if (opts?.symbolicFullName) {
      args.push('--symbolic-full-name');
    }
    if (opts?.quiet) {
      args.push('--quiet');
    }

    // With the separator Git reads the ref as a revision even when a file of the same name
    // exists (without it, a name that is only a file is printed back); --revs-only keeps the
    // separator out of the output.
    args.push('--revs-only', checkedOperand('revParse', 'ref', refOrOpts), '--');

    const result = await runner.run(context, args, { signal: opts?.signal });
    // --verify --quiet exits 1 without output when the ref cannot be resolved
    if (opts?.quiet && result.exitCode === 1 && !result.aborted) {
      return undefined;
    }
    runner.checkResult(context, args, result);
    return outputLine(result.stdout);
  }

  validateRevParseQuery(refOrOpts);
  if ('pathFormat' in refOrOpts && refOrOpts.pathFormat) {
    args.push(`--path-format=${refOrOpts.pathFormat}`);
  }

  // Handle options object cases
  const queryOpts = refOrOpts;

  // Path queries
  if ('gitDir' in queryOpts && queryOpts.gitDir) {
    args.push('--git-dir');
  } else if ('absoluteGitDir' in queryOpts && queryOpts.absoluteGitDir) {
    args.push('--absolute-git-dir');
  } else if ('gitCommonDir' in queryOpts && queryOpts.gitCommonDir) {
    args.push('--git-common-dir');
  } else if ('showToplevel' in queryOpts && queryOpts.showToplevel) {
    args.push('--show-toplevel');
  } else if ('showCdup' in queryOpts && queryOpts.showCdup) {
    args.push('--show-cdup');
  } else if ('showPrefix' in queryOpts && queryOpts.showPrefix) {
    args.push('--show-prefix');
  } else if ('showSuperprojectWorkingTree' in queryOpts && queryOpts.showSuperprojectWorkingTree) {
    args.push('--show-superproject-working-tree');
  } else if ('sharedIndexPath' in queryOpts && queryOpts.sharedIndexPath) {
    args.push('--shared-index-path');
  } else if ('gitPath' in queryOpts && typeof queryOpts.gitPath === 'string') {
    args.push('--git-path', queryOpts.gitPath);
  } else if ('resolveGitDir' in queryOpts && typeof queryOpts.resolveGitDir === 'string') {
    args.push('--resolve-git-dir', queryOpts.resolveGitDir);
  }
  // Boolean queries
  else if ('isInsideGitDir' in queryOpts && queryOpts.isInsideGitDir) {
    args.push('--is-inside-git-dir');
  } else if ('isInsideWorkTree' in queryOpts && queryOpts.isInsideWorkTree) {
    args.push('--is-inside-work-tree');
  } else if ('isBareRepository' in queryOpts && queryOpts.isBareRepository) {
    args.push('--is-bare-repository');
  } else if ('isShallowRepository' in queryOpts && queryOpts.isShallowRepository) {
    args.push('--is-shallow-repository');
  }
  // List queries
  else if ('all' in queryOpts && queryOpts.all) {
    if ('exclude' in queryOpts && queryOpts.exclude !== undefined) {
      args.push(`--exclude=${queryOpts.exclude}`);
    }
    if ('excludeHidden' in queryOpts && queryOpts.excludeHidden) {
      args.push(`--exclude-hidden=${queryOpts.excludeHidden}`);
    }
    args.push('--all');
  } else if ('branches' in queryOpts && isListed(queryOpts.branches)) {
    if ('exclude' in queryOpts && queryOpts.exclude !== undefined) {
      args.push(`--exclude=${queryOpts.exclude}`);
    }
    if ('excludeHidden' in queryOpts && queryOpts.excludeHidden) {
      args.push(`--exclude-hidden=${queryOpts.excludeHidden}`);
    }
    if (typeof queryOpts.branches === 'string') {
      args.push(`--branches=${queryOpts.branches}`);
    } else {
      args.push('--branches');
    }
  } else if ('tags' in queryOpts && isListed(queryOpts.tags)) {
    if ('exclude' in queryOpts && queryOpts.exclude !== undefined) {
      args.push(`--exclude=${queryOpts.exclude}`);
    }
    if ('excludeHidden' in queryOpts && queryOpts.excludeHidden) {
      args.push(`--exclude-hidden=${queryOpts.excludeHidden}`);
    }
    if (typeof queryOpts.tags === 'string') {
      args.push(`--tags=${queryOpts.tags}`);
    } else {
      args.push('--tags');
    }
  } else if ('remotes' in queryOpts && isListed(queryOpts.remotes)) {
    if ('exclude' in queryOpts && queryOpts.exclude !== undefined) {
      args.push(`--exclude=${queryOpts.exclude}`);
    }
    if ('excludeHidden' in queryOpts && queryOpts.excludeHidden) {
      args.push(`--exclude-hidden=${queryOpts.excludeHidden}`);
    }
    if (typeof queryOpts.remotes === 'string') {
      args.push(`--remotes=${queryOpts.remotes}`);
    } else {
      args.push('--remotes');
    }
  } else if ('glob' in queryOpts && typeof queryOpts.glob === 'string') {
    if ('exclude' in queryOpts && queryOpts.exclude !== undefined) {
      args.push(`--exclude=${queryOpts.exclude}`);
    }
    if ('excludeHidden' in queryOpts && queryOpts.excludeHidden) {
      args.push(`--exclude-hidden=${queryOpts.excludeHidden}`);
    }
    args.push(`--glob=${queryOpts.glob}`);
  } else if ('disambiguate' in queryOpts && typeof queryOpts.disambiguate === 'string') {
    args.push(`--disambiguate=${queryOpts.disambiguate}`);
  }
  // Other queries
  else if ('showObjectFormat' in queryOpts && queryOpts.showObjectFormat) {
    if (queryOpts.showObjectFormat === true) {
      args.push('--show-object-format');
    } else {
      args.push(`--show-object-format=${queryOpts.showObjectFormat}`);
    }
  } else if ('showRefFormat' in queryOpts && queryOpts.showRefFormat) {
    args.push('--show-ref-format');
  } else if ('localEnvVars' in queryOpts && queryOpts.localEnvVars) {
    args.push('--local-env-vars');
  }

  const result = await runner.runOrThrow(context, args, {
    signal: queryOpts.signal,
  });

  // Not trimmed: a path or ref name may end in whitespace.
  const output = outputLine(result.stdout);

  // Boolean queries
  if (
    ('isInsideGitDir' in queryOpts && queryOpts.isInsideGitDir) ||
    ('isInsideWorkTree' in queryOpts && queryOpts.isInsideWorkTree) ||
    ('isBareRepository' in queryOpts && queryOpts.isBareRepository) ||
    ('isShallowRepository' in queryOpts && queryOpts.isShallowRepository)
  ) {
    return output === 'true';
  }

  // List queries
  if (
    ('all' in queryOpts && queryOpts.all) ||
    ('branches' in queryOpts && isListed(queryOpts.branches)) ||
    ('tags' in queryOpts && isListed(queryOpts.tags)) ||
    ('remotes' in queryOpts && isListed(queryOpts.remotes)) ||
    ('glob' in queryOpts && typeof queryOpts.glob === 'string') ||
    ('disambiguate' in queryOpts && typeof queryOpts.disambiguate === 'string') ||
    ('localEnvVars' in queryOpts && queryOpts.localEnvVars)
  ) {
    return output ? output.split(/\r?\n/).filter((line) => line.length > 0) : [];
  }

  // Path and other queries return string
  return output;
}
