import { validRefnameFormat } from '../constraints/refname.js';
import {
  checkedBooleanOrNo,
  checkedOperand,
  checkedOperands,
  checkedOptionChoice,
  checkedOptionValue,
  checkedString,
} from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type { FetchOpts, FetchRefUpdate, PushOpts, PushRefUpdate } from '../core/repo.js';
import { parseFetchPorcelain, parsePushPorcelain } from '../core/transfer-porcelain.js';
import { type ExecOpts, type ExecutionContext, GitArgumentError } from '../core/types.js';
import type { CliRunner } from '../runner/cli-runner.js';
import { EXEC_OPTION_KEYS, optionKeys, refusedKeys, snapshotOptions } from './options-snapshot.js';

const FETCH_OPTION_KEYS = [
  ...optionKeys<FetchOpts>({
    remote: true,
    remotes: true,
    refspec: true,
    prune: true,
    tags: true,
    depth: true,
    verbose: true,
    quiet: true,
    progress: true,
    all: true,
    setUpstream: true,
    append: true,
    atomic: true,
    force: true,
    noTags: true,
    jobs: true,
    prefetch: true,
    pruneTags: true,
    recurseSubmodules: true,
    dryRun: true,
    porcelain: true,
    writeFetchHead: true,
    keep: true,
    updateHeadOk: true,
    shallowSince: true,
    shallowExclude: true,
    deepen: true,
    unshallow: true,
    refetch: true,
    updateShallow: true,
    refmap: true,
    ipv4: true,
    ipv6: true,
    filter: true,
    showForcedUpdates: true,
    writeCommitGraph: true,
    serverOption: true,
    negotiationTip: true,
    autoMaintenance: true,
  }),
  ...refusedKeys<FetchOpts>('multiple'),
  ...EXEC_OPTION_KEYS,
];

/** Run `git fetch` with the convenience options; remote and refspecs must not look like options. */
export async function fetch(
  runner: CliRunner,
  context: ExecutionContext,
  options?: FetchOpts & ExecOpts,
): Promise<FetchRefUpdate[] | undefined> {
  // Validate and build from one snapshot: see snapshotOptions.
  const opts = snapshotOptions(options, FETCH_OPTION_KEYS);
  // Check operands before option probes can spawn Git.
  // An empty remote is refused rather than passed on: `git fetch ''` fetches nothing and exits 0
  // (Git 2.56.1 and 2.98.0). Dropping it would fetch the default remote instead.
  const remote =
    opts?.remote === undefined
      ? undefined
      : checkedOperand('fetch', 'remote', fetchRemote(opts.remote));
  const remotes = opts?.remotes === undefined ? undefined : fetchRemotes(opts.remotes);
  // An empty refspec is passed on: `git fetch <remote> ''` fetches the remote's HEAD into
  // FETCH_HEAD only, which differs from leaving refspec out.
  const refspecs =
    opts?.refspec !== undefined
      ? checkedOperands(
          'fetch',
          'refspec',
          Array.isArray(opts.refspec) ? opts.refspec : [opts.refspec],
        )
      : [];
  await runner.validateFetchOptions(context, opts, { signal: opts?.signal });
  const args = ['fetch'];

  // Git reports progress to a pipe only with --progress; an explicit `progress` wins.
  const progress = opts?.progress;
  if (progress === true || (progress === undefined && opts?.onProgress)) {
    args.push('--progress');
  } else if (progress === false) {
    args.push('--no-progress');
  }

  // Verbosity options
  if (opts?.verbose) {
    args.push('--verbose');
  }

  if (opts?.quiet) {
    args.push('--quiet');
  }

  // Fetch from all remotes
  if (opts?.all) {
    args.push('--all');
  }

  // Set upstream tracking
  if (opts?.setUpstream) {
    args.push('--set-upstream');
  }

  // Append to FETCH_HEAD
  if (opts?.append) {
    args.push('--append');
  }

  // Atomic transaction
  if (opts?.atomic) {
    args.push('--atomic');
  }

  // Force update
  if (opts?.force) {
    args.push('--force');
  }

  // Prune options
  checkedBooleanOrNo('fetch', 'prune', opts?.prune);
  if (opts?.prune === 'no') {
    args.push('--no-prune');
  } else if (opts?.prune) {
    args.push('--prune');
  }

  checkedBooleanOrNo('fetch', 'pruneTags', opts?.pruneTags);
  if (opts?.pruneTags === 'no') {
    args.push('--no-prune-tags');
  } else if (opts?.pruneTags) {
    args.push('--prune-tags');
  }

  // Tag handling
  if (opts?.tags) {
    args.push('--tags');
  }
  if (opts?.noTags) {
    args.push('--no-tags');
  }

  // Parallel jobs for submodules
  if (opts?.jobs !== undefined) {
    args.push(`--jobs=${opts.jobs}`);
  }

  // Prefetch mode
  if (opts?.prefetch) {
    args.push('--prefetch');
  }

  // Submodule recursion
  checkedOptionChoice(
    'fetch',
    'recurseSubmodules',
    opts?.recurseSubmodules,
    [true, false, 'yes', 'on-demand', 'no'].includes(opts?.recurseSubmodules as never),
    "true, false, 'yes', 'on-demand' or 'no'",
  );
  if (opts?.recurseSubmodules !== undefined) {
    if (opts.recurseSubmodules === true || opts.recurseSubmodules === 'yes') {
      args.push('--recurse-submodules=yes');
    } else if (opts.recurseSubmodules === 'on-demand') {
      args.push('--recurse-submodules=on-demand');
    } else if (opts.recurseSubmodules === 'no' || opts.recurseSubmodules === false) {
      args.push('--recurse-submodules=no');
    }
  }

  // Dry run
  if (opts?.dryRun) {
    args.push('--dry-run');
  }

  // Ref updates on stdout, one line per ref (parsed into the result)
  if (opts?.porcelain) {
    args.push('--porcelain');
  }

  // FETCH_HEAD writing
  if (opts?.writeFetchHead === false) {
    args.push('--no-write-fetch-head');
  }

  // Keep downloaded pack
  if (opts?.keep) {
    args.push('--keep');
  }

  // Update head
  if (opts?.updateHeadOk) {
    args.push('--update-head-ok');
  }

  // Shallow clone options
  if (opts?.depth !== undefined) {
    args.push(`--depth=${opts.depth}`);
  }

  // An empty date is passed on; Git then fails ("no commits selected for shallow requests").
  if (opts?.shallowSince !== undefined) {
    const since =
      opts.shallowSince instanceof Date
        ? opts.shallowSince.toISOString()
        : checkedString('fetch', 'shallowSince', opts.shallowSince);
    args.push(`--shallow-since=${since}`);
  }

  if (opts?.shallowExclude !== undefined) {
    const excludes = Array.isArray(opts.shallowExclude)
      ? opts.shallowExclude
      : [opts.shallowExclude];
    for (const exclude of excludes) {
      args.push(`--shallow-exclude=${checkedOptionValue('fetch', 'shallowExclude', exclude)}`);
    }
  }

  if (opts?.deepen !== undefined) {
    args.push(`--deepen=${opts.deepen}`);
  }

  if (opts?.unshallow) {
    args.push('--unshallow');
  }

  // Refetch all objects
  if (opts?.refetch) {
    args.push('--refetch');
  }

  // Update shallow boundary
  if (opts?.updateShallow) {
    args.push('--update-shallow');
  }

  // Refmap override; an empty refmap is meaningful (no remote-tracking updates)
  if (opts?.refmap !== undefined) {
    args.push(`--refmap=${opts.refmap}`);
  }

  // Network options
  if (opts?.ipv4) {
    args.push('--ipv4');
  }

  if (opts?.ipv6) {
    args.push('--ipv6');
  }

  // Partial clone filter
  if (opts?.filter !== undefined) {
    args.push(`--filter=${checkedOptionValue('fetch', 'filter', opts.filter)}`);
  }

  // Show forced updates
  if (opts?.showForcedUpdates !== undefined) {
    args.push(opts.showForcedUpdates ? '--show-forced-updates' : '--no-show-forced-updates');
  }

  // Write commit graph
  checkedBooleanOrNo('fetch', 'writeCommitGraph', opts?.writeCommitGraph);
  if (opts?.writeCommitGraph === 'no') {
    args.push('--no-write-commit-graph');
  } else if (opts?.writeCommitGraph) {
    args.push('--write-commit-graph');
  }

  args.push(...serverOptionArgs(opts?.serverOption));
  args.push(...negotiationTipArgs('fetch', opts?.negotiationTip));

  if (opts?.autoMaintenance !== undefined) {
    // `--auto-gc` is the spelling every supported Git knows; 2.29 added `--auto-maintenance`.
    args.push(opts.autoMaintenance ? '--auto-gc' : '--no-auto-gc');
  }

  // Remote and refspec (must be last)
  if (remote) {
    args.push(remote);
  }

  if (remotes) {
    args.push('--multiple', ...remotes);
  }

  args.push(...refspecs);

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    onProgress: opts?.onProgress,
  });
  // A parallel fetch of several remotes writes each remote's ref lines to stderr
  return opts?.porcelain ? parseFetchPorcelain(result.stdout, result.stderr) : undefined;
}

/** `--server-option=<option>` for each server option (protocol v2). */
export function serverOptionArgs(value: string | string[] | undefined): string[] {
  const options = value === undefined ? [] : typeof value === 'string' ? [value] : value;
  return options.map((option) => `--server-option=${option}`);
}

/** `--negotiation-tip=<revision>` for each tip; an empty tip is refused. */
export function negotiationTipArgs(
  command: string,
  value: string | string[] | undefined,
): string[] {
  const tips = value === undefined ? [] : typeof value === 'string' ? [value] : value;
  return tips.map((tip) => {
    if (tip === '') {
      // Git 2.55 skips it and older Git dies with "is not a valid object"; neither is useful.
      throw new GitArgumentError(`${command}: negotiationTip must not be empty`);
    }
    return `--negotiation-tip=${tip}`;
  });
}

/** Run `git push` with the convenience options; remote and refspecs must not look like options. */
export async function push(
  runner: CliRunner,
  context: ExecutionContext,
  opts?: PushOpts & ExecOpts,
): Promise<PushRefUpdate[] | undefined> {
  validateOptions('push', opts);
  const lease = opts?.forceWithLease;
  // Git 2.98 refuses a lease whose ref is not a valid ref name; earlier releases silently ignore
  // it, so the push is not forced and fails as non-fast-forward instead of naming the bad ref.
  if (
    typeof lease === 'object' &&
    (typeof lease.refname !== 'string' || !validRefnameFormat(lease.refname, true))
  ) {
    const shown =
      typeof lease.refname === 'string' ? JSON.stringify(lease.refname) : typeof lease.refname;
    throw new GitArgumentError(`push: forceWithLease.refname is not a valid ref name: ${shown}`);
  }
  const args = ['push'];

  // Read the progress option and callbacks once, so a getter gives the argv and the runner the
  // same value. Git reports progress to a pipe only with --progress; an explicit `progress` wins
  // (git and LFS progress are streamed over stderr).
  const progress = opts?.progress;
  const onProgress = opts?.onProgress;
  const onLfsProgress = opts?.onLfsProgress;
  // Read once, so the argv and the result follow the same value
  const porcelain = opts?.porcelain;
  if (progress === true || (progress === undefined && (onProgress || onLfsProgress))) {
    args.push('--progress');
  } else if (progress === false) {
    args.push('--no-progress');
  }

  // Verbosity options
  if (opts?.verbose) {
    args.push('--verbose');
  }

  if (opts?.quiet) {
    args.push('--quiet');
  }

  // Repository override
  // An empty repo, remote or refspec is not dropped (which would push to the default remote):
  // Git refuses each of them, and an empty repo is refused here.
  if (opts?.repo !== undefined) {
    args.push(`--repo=${checkedOptionValue('push', 'repo', opts.repo)}`);
  }

  // Push all branches
  if (opts?.all) {
    args.push('--all');
  } else if (opts?.branches) {
    args.push('--branches');
  }

  // Mirror mode
  if (opts?.mirror) {
    args.push('--mirror');
  }

  // Delete refs
  if (opts?.deleteRefs) {
    args.push('--delete');
  }

  // Force options
  if (opts?.force) {
    args.push('--force');
  }
  if (opts?.forceWithLease !== undefined && opts.forceWithLease !== false) {
    if (opts.forceWithLease === true) {
      args.push('--force-with-lease');
    } else {
      // ForceWithLeaseOpts: { refname: string; expect?: string }
      const leaseOpts = opts.forceWithLease;
      if (leaseOpts.expect !== undefined) {
        args.push(`--force-with-lease=${leaseOpts.refname}:${leaseOpts.expect}`);
      } else {
        args.push(`--force-with-lease=${leaseOpts.refname}`);
      }
    }
  }

  checkedBooleanOrNo('push', 'forceIfIncludes', opts?.forceIfIncludes);
  if (opts?.forceIfIncludes === 'no') {
    args.push('--no-force-if-includes');
  } else if (opts?.forceIfIncludes) {
    args.push('--force-if-includes');
  }

  // Dry run
  if (opts?.dryRun) {
    args.push('--dry-run');
  }

  // Ref updates on stdout, one line per ref (parsed into the result)
  if (porcelain) {
    args.push('--porcelain');
  }

  // Submodule recursion
  checkedOptionChoice(
    'push',
    'recurseSubmodules',
    opts?.recurseSubmodules,
    ['check', 'on-demand', 'only', 'no'].includes(opts?.recurseSubmodules as never),
    "'check', 'on-demand', 'only' or 'no'",
  );
  if (opts?.recurseSubmodules) {
    args.push(`--recurse-submodules=${opts.recurseSubmodules}`);
  }

  // Thin pack
  if (opts?.thin === false) {
    args.push('--no-thin');
  }

  // Prune remote-tracking branches
  if (opts?.prune) {
    args.push('--prune');
  }

  // Tag handling
  if (opts?.tags) {
    args.push('--tags');
  }

  checkedBooleanOrNo('push', 'followTags', opts?.followTags);
  if (opts?.followTags === 'no') {
    args.push('--no-follow-tags');
  } else if (opts?.followTags) {
    args.push('--follow-tags');
  }

  // Atomic transaction
  if (opts?.atomic) {
    args.push('--atomic');
  }

  // Push options
  // An empty push option is sent as one, as `git push --push-option=` does.
  if (opts?.pushOption !== undefined) {
    const pushOptions = Array.isArray(opts.pushOption) ? opts.pushOption : [opts.pushOption];
    for (const opt of pushOptions) {
      args.push('--push-option', opt);
    }
  }

  // Set upstream tracking
  if (opts?.setUpstream) {
    args.push('--set-upstream');
  }

  // Bypass pre-push hook
  if (opts?.noVerify) {
    args.push('--no-verify');
  }

  // GPG signing
  checkedOptionChoice(
    'push',
    'signed',
    opts?.signed,
    [true, false, 'if-asked', 'no'].includes(opts?.signed as never),
    "true, false, 'if-asked' or 'no'",
  );
  if (opts?.signed !== undefined) {
    if (opts.signed === true) {
      args.push('--signed');
    } else if (opts.signed === 'if-asked') {
      args.push('--signed=if-asked');
    } else if (opts.signed === 'no') {
      args.push('--no-signed');
    }
  }

  // Network options
  if (opts?.ipv4) {
    args.push('--ipv4');
  }

  if (opts?.ipv6) {
    args.push('--ipv6');
  }

  // Remote and refspec (must be last)
  if (opts?.remote !== undefined) {
    args.push(checkedOperand('push', 'remote', opts.remote));
  }

  if (opts?.refspec !== undefined) {
    const refspecs = Array.isArray(opts.refspec) ? opts.refspec : [opts.refspec];
    args.push(...checkedOperands('push', 'refspec', refspecs));
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    onProgress,
    onLfsProgress,
  });
  return porcelain ? parsePushPorcelain(result.stdout) : undefined;
}

/** The `--multiple` remotes, refused when the list or a name is empty or a name looks like an option. */
function fetchRemotes(value: readonly string[]): string[] {
  const remotes = checkedOperands('fetch', 'remotes', value);
  if (remotes.includes('')) {
    throw new GitArgumentError(
      "fetch: remotes must not contain an empty name; git fetch --multiple '' names no remote.",
    );
  }
  if (remotes.length === 0) {
    throw new GitArgumentError(
      'fetch: remotes must name at least one remote or group; git fetch --multiple alone fetches ' +
        'the default remote. Leave remotes out to fetch from the default remote.',
    );
  }
  return remotes;
}

/** The fetch remote, refused when empty: Git 2.56 and later fetch nothing and still exit 0. */
function fetchRemote(value: string): string {
  if (value === '') {
    throw new GitArgumentError(
      "fetch: remote must not be empty; git fetch '' names no remote (Git 2.56 and later fetch " +
        'nothing and exit 0). ' +
        'Leave remote out to fetch from the default remote.',
    );
  }
  return value;
}
