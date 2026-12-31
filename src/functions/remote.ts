import {
  checkedOperand,
  checkedOperands,
  checkedOptionChoice,
  checkedOptionValue,
} from '../core/operands.js';
import { validateInput, validateOptions } from '../core/option-rules.js';
import type {
  RemoteAddOpts,
  RemoteGetUrlOpts,
  RemoteInfo,
  RemotePruneOpts,
  RemoteSetBranchesOpts,
  RemoteSetHeadOpts,
  RemoteShowOpts,
  RemoteUpdateOpts,
  RemoteUrlOpts,
  Repo,
} from '../core/repo.js';
import { type ExecOpts, GitArgumentError } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { outputLine, outputLines } from '../parsers/index.js';
import { untranslatedTextDomainDir } from '../runner/cli-runner.js';

/**
 * List remotes
 *
 * Wraps: `git remote -v`
 */
export async function remoteList(repo: Repo, opts?: ExecOpts): Promise<RemoteInfo[]> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const result = await runner.runOrThrow(context, ['remote', '-v'], {
    signal: opts?.signal,
  });

  const remotes = new Map<string, RemoteInfo>();

  // Not trimmed: a URL may end in spaces.
  for (const line of outputLines(result.stdout)) {
    // Format: origin	https://github.com/user/repo.git (fetch)
    // Format: origin	https://github.com/user/repo.git (push)
    // A promisor remote's fetch line ends in its filter, such as " [blob:none]".
    const match = line.match(/^([^\t]+)\t(.*) \((fetch|push)\)(?: \[.*\])?$/s);
    // A remote without a URL (only a pushurl, or only other keys such as a fetch refspec) gets a
    // line with its name and nothing after the tab in place of the fetch line.
    const bare = match ? undefined : line.match(/^(.+)\t$/);
    if (bare?.[1] !== undefined && !remotes.has(bare[1])) {
      remotes.set(bare[1], { name: bare[1], fetchUrl: '', pushUrl: '', pushUrls: [] });
    }
    if (match) {
      const name = match[1];
      const url = match[2];
      const type = match[3];
      if (name !== undefined && url !== undefined) {
        const existing = remotes.get(name);
        if (existing) {
          if (type === 'fetch') {
            existing.fetchUrl = url;
          } else if (type === 'push') {
            existing.pushUrl = url;
            existing.pushUrls.push(url);
          }
        } else {
          remotes.set(name, {
            name,
            fetchUrl: type === 'fetch' ? url : '',
            pushUrl: type === 'push' ? url : '',
            pushUrls: type === 'push' ? [url] : [],
          });
        }
      }
    }
  }

  // Git prints a push line for every URL it pushes to, so these fill nothing in for a remote
  // that has a URL. A remote with no URL keeps an empty `fetchUrl`: its `pushurl` is not where
  // `git fetch` fetches from.
  for (const remote of remotes.values()) {
    if (!remote.pushUrl && remote.fetchUrl) {
      remote.pushUrl = remote.fetchUrl;
    }
    if (remote.pushUrls.length === 0 && remote.pushUrl) {
      remote.pushUrls.push(remote.pushUrl);
    }
  }

  return Array.from(remotes.values());
}

/**
 * Add a remote
 *
 * Wraps: `git remote add <name> <url>`
 */
export async function remoteAdd(
  repo: Repo,
  name: string,
  url: string,
  opts?: RemoteAddOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('remoteAdd', opts);
  validateInput('remoteAdd', { name, track: opts?.track, fetch: opts?.fetch }, 'remoteAdd');
  const args = ['remote', 'add'];

  if (opts?.track !== undefined) {
    args.push('-t', opts.track);
  }

  if (opts?.fetch) {
    args.push('-f');
  }

  checkedOptionChoice(
    'remoteAdd',
    'mirror',
    opts?.mirror,
    opts?.mirror === 'fetch' || opts?.mirror === 'push',
    "'fetch' or 'push'",
  );
  if (opts?.mirror === 'fetch') {
    args.push('--mirror=fetch');
  } else if (opts?.mirror === 'push') {
    args.push('--mirror=push');
  }

  // New option
  if (opts?.tags === true) {
    args.push('--tags');
  } else if (opts?.tags === false) {
    args.push('--no-tags');
  }

  args.push(checkedOperand('remoteAdd', 'name', name), checkedOperand('remoteAdd', 'url', url));

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Remove a remote
 *
 * Wraps: `git remote remove <name>`
 */
export async function remoteRemove(repo: Repo, name: string, opts?: ExecOpts): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  await runner.runOrThrow(
    context,
    ['remote', 'remove', checkedOperand('remoteRemove', 'name', name)],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * Rename a remote
 *
 * Wraps: `git remote rename <old> <new>`
 */
export async function remoteRename(
  repo: Repo,
  oldName: string,
  newName: string,
  opts?: ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  validateInput('remoteRename', { operands: [oldName, newName] }, 'remoteRename');
  await runner.runOrThrow(
    context,
    [
      'remote',
      'rename',
      checkedOperand('remoteRename', 'oldName', oldName),
      checkedOperand('remoteRename', 'newName', newName),
    ],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * Get remote URL
 *
 * Wraps: `git remote get-url <name>`
 *
 * Resolves with the first URL, or with `all: true` with every URL (`--all`). Throws `GitError`
 * when the remote does not exist, unless `allowMissing` is `true`.
 */
export function remoteGetUrl(
  repo: Repo,
  name: string,
  opts: RemoteGetUrlOpts & { all: true; allowMissing?: false | undefined } & ExecOpts,
): Promise<string[]>;
export function remoteGetUrl(
  repo: Repo,
  name: string,
  opts: RemoteGetUrlOpts & { all: true; allowMissing: true } & ExecOpts,
): Promise<string[] | undefined>;
export function remoteGetUrl(
  repo: Repo,
  name: string,
  opts?: RemoteGetUrlOpts & {
    all?: false | undefined;
    allowMissing?: false | undefined;
  } & ExecOpts,
): Promise<string>;
export function remoteGetUrl(
  repo: Repo,
  name: string,
  opts: RemoteGetUrlOpts & { all?: false | undefined; allowMissing: true } & ExecOpts,
): Promise<string | undefined>;
export function remoteGetUrl(
  repo: Repo,
  name: string,
  opts: RemoteGetUrlOpts & { all: true } & ExecOpts,
): Promise<string[] | undefined>;
export function remoteGetUrl(
  repo: Repo,
  name: string,
  opts: RemoteGetUrlOpts & { all?: false | undefined } & ExecOpts,
): Promise<string | undefined>;
export function remoteGetUrl(
  repo: Repo,
  name: string,
  opts?: RemoteGetUrlOpts & ExecOpts,
): Promise<string | string[] | undefined>;
export async function remoteGetUrl(
  repo: Repo,
  name: string,
  opts?: RemoteGetUrlOpts & ExecOpts,
): Promise<string | string[] | undefined> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const args = ['remote', 'get-url'];
  // Read once, so the argv and the result follow the same value
  const all = opts?.all === true;

  if (opts?.push) {
    args.push('--push');
  }

  if (all) {
    args.push('--all');
  }

  args.push(checkedOperand('remoteGetUrl', 'name', name));

  const result = await runner.run(context, args, {
    signal: opts?.signal,
  });
  if (opts?.allowMissing === true && !result.aborted && !result.signal) {
    // Git 2.30+ exits with 2 only for a remote that is not configured in the repository.
    if (result.exitCode === 2) {
      return undefined;
    }
    // Older Git dies with 128 for it too. Tell that apart from other failures by whether
    // `git remote` knows the name, without depending on the (translated) message.
    if (result.exitCode === 128) {
      const remotes = await runner.run(context, ['remote'], { signal: opts.signal });
      if (
        remotes.exitCode === 0 &&
        !remotes.aborted &&
        !remotes.stdout.split(/\r?\n/).includes(name)
      ) {
        return undefined;
      }
    }
  }
  runner.checkResult(context, args, result);

  return all ? outputLines(result.stdout) : outputLine(result.stdout);
}

/**
 * Set remote URL
 *
 * Wraps: `git remote set-url <name> <url> [<oldUrl>]`, `git remote set-url --add <name> <url>`
 * and `git remote set-url --delete <name> <url>`
 */
export async function remoteSetUrl(
  repo: Repo,
  name: string,
  url: string,
  opts?: RemoteUrlOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const args = ['remote', 'set-url'];
  const add = opts?.add === true;
  const remove = opts?.delete === true;
  const oldUrl = opts?.oldUrl;
  // Git dies on --add with --delete, and prints its usage for an old URL with either.
  if (add && remove) {
    throw new GitArgumentError(
      "remoteSetUrl: add and delete cannot be combined (Git: --add --delete doesn't make sense)",
    );
  }
  if (oldUrl !== undefined && (add || remove)) {
    throw new GitArgumentError(
      'remoteSetUrl: oldUrl only replaces a URL; Git takes no old URL with --add or --delete',
    );
  }

  if (opts?.push) {
    args.push('--push');
  }

  if (add) {
    args.push('--add');
  }

  if (remove) {
    args.push('--delete');
  }

  args.push(
    checkedOperand('remoteSetUrl', 'name', name),
    checkedOperand('remoteSetUrl', 'url', url),
  );

  if (oldUrl !== undefined) {
    args.push(checkedOperand('remoteSetUrl', 'oldUrl', oldUrl));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Set remote HEAD
 *
 * Wraps: `git remote set-head <remote> <branch>`
 */
export async function remoteSetHead(
  repo: Repo,
  remote: string,
  branch?: string,
  opts?: RemoteSetHeadOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('remoteSetHead', opts);
  validateInput(
    'remoteSetHead',
    {
      remote,
      operands: branch === undefined ? [remote] : [remote, branch],
      auto: opts?.auto,
      delete: opts?.delete,
    },
    'remoteSetHead',
  );
  const args = ['remote', 'set-head'];

  if (opts?.auto) {
    args.push('--auto');
  } else if (opts?.delete) {
    args.push('--delete');
  }

  args.push(checkedOperand('remoteSetHead', 'remote', remote));

  if (branch !== undefined && !opts?.auto && !opts?.delete) {
    args.push(
      checkedOperand(
        'remoteSetHead',
        'branch',
        checkedOptionValue('remoteSetHead', 'branch', branch),
      ),
    );
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Show information about a remote
 *
 * Wraps: `git remote show <remote>`
 */
export async function remoteShow(
  repo: Repo,
  remote: string,
  opts?: RemoteShowOpts & ExecOpts,
): Promise<string> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const args = ['remote', 'show'];

  if (opts?.noQuery) {
    args.push('-n');
  }

  args.push(checkedOperand('remoteShow', 'remote', remote));

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  return result.stdout;
}

/**
 * Prune stale remote-tracking branches
 *
 * Wraps: `git remote prune <remote>`
 */
export async function remotePrune(
  repo: Repo,
  remote: string,
  opts?: RemotePruneOpts & ExecOpts,
): Promise<string[]> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const args = ['remote', 'prune'];

  if (opts?.dryRun) {
    args.push('--dry-run');
  }

  args.push(checkedOperand('remotePrune', 'remote', remote));

  // Untranslated, so that the lines below can be recognised.
  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    env: { GIT_TEXTDOMAINDIR: untranslatedTextDomainDir() },
  });

  // Parse pruned refs from output
  const pruned: string[] = [];
  // Not trimmed: a ref name may end in Unicode whitespace.
  for (const line of outputLines(result.stdout)) {
    // " * [pruned] origin/some-branch", or " * [would prune] origin/some-branch" with --dry-run
    const match = line.match(/^ \* \[(?:pruned|would prune)\] (.+)$/s);
    const ref = match?.[1];
    if (ref) {
      pruned.push(ref);
    }
  }

  return pruned;
}

/**
 * Update remotes
 *
 * Wraps: `git remote update`
 */
export async function remoteUpdate(
  repo: Repo,
  remotes?: string[],
  opts?: RemoteUpdateOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const args = ['remote', 'update'];

  if (opts?.prune) {
    args.push('--prune');
  }

  if (remotes && remotes.length > 0) {
    args.push(...checkedOperands('remoteUpdate', 'remotes', remotes));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Set tracked branches for a remote
 *
 * Wraps: `git remote set-branches [--add] <remote> <branch>...`
 *
 * Without `add`, the branches replace every `remote.<remote>.fetch` refspec. An empty `branches`
 * array is passed to Git as is, and Git then removes all of them, so a later fetch from that
 * remote without a refspec updates no remote-tracking branches (it still writes `FETCH_HEAD`); a
 * fetch with an explicit refspec such as `refs/heads/main:refs/remotes/origin/main` still updates
 * the ones it names. Check a computed list before passing it. With `add`, an empty array changes
 * nothing.
 */
export async function remoteSetBranches(
  repo: Repo,
  remote: string,
  branches: string[],
  opts?: RemoteSetBranchesOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const args = ['remote', 'set-branches'];

  if (opts?.add) {
    args.push('--add');
  }

  args.push(
    checkedOperand('remoteSetBranches', 'remote', remote),
    ...checkedOperands('remoteSetBranches', 'branches', branches),
  );

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}
