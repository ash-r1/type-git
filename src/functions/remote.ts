import { checkedOperand, checkedOperands, checkedOptionValue } from '../core/operands.js';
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
} from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { type RepoHandle, repoStateOf } from '../internal/repo-state.js';
import { parseLines } from '../parsers/index.js';

export async function remoteList(repo: RepoHandle, opts?: ExecOpts): Promise<RemoteInfo[]> {
  const { runner, context } = repoStateOf(repo);
  const result = await runner.runOrThrow(context, ['remote', '-v'], {
    signal: opts?.signal,
  });

  const remotes = new Map<string, RemoteInfo>();

  for (const line of parseLines(result.stdout)) {
    // Format: origin	https://github.com/user/repo.git (fetch)
    // Format: origin	https://github.com/user/repo.git (push)
    const match = line.match(/^(\S+)\t(.+?)\s+\((fetch|push)\)$/);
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
          }
        } else {
          remotes.set(name, {
            name,
            fetchUrl: type === 'fetch' ? url : '',
            pushUrl: type === 'push' ? url : '',
          });
        }
      }
    }
  }

  // Fill in missing URLs (they're often the same)
  for (const remote of remotes.values()) {
    if (!remote.fetchUrl && remote.pushUrl) {
      remote.fetchUrl = remote.pushUrl;
    }
    if (!remote.pushUrl && remote.fetchUrl) {
      remote.pushUrl = remote.fetchUrl;
    }
  }

  return Array.from(remotes.values());
}

export async function remoteAdd(
  repo: RepoHandle,
  name: string,
  url: string,
  opts?: RemoteAddOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  validateOptions('remoteAdd', opts);
  validateInput('remoteAdd', { name, track: opts?.track, fetch: opts?.fetch }, 'remote.add');
  const args = ['remote', 'add'];

  if (opts?.track !== undefined) {
    args.push('-t', opts.track);
  }

  if (opts?.fetch) {
    args.push('-f');
  }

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

  args.push(checkedOperand('remote.add', 'name', name), checkedOperand('remote.add', 'url', url));

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

export async function remoteRemove(repo: RepoHandle, name: string, opts?: ExecOpts): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  await runner.runOrThrow(
    context,
    ['remote', 'remove', checkedOperand('remote.remove', 'name', name)],
    {
      signal: opts?.signal,
    },
  );
}

export async function remoteRename(
  repo: RepoHandle,
  oldName: string,
  newName: string,
  opts?: ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  validateInput('remoteRename', { operands: [oldName, newName] }, 'remote.rename');
  await runner.runOrThrow(
    context,
    [
      'remote',
      'rename',
      checkedOperand('remote.rename', 'oldName', oldName),
      checkedOperand('remote.rename', 'newName', newName),
    ],
    {
      signal: opts?.signal,
    },
  );
}

export async function remoteGetUrl(
  repo: RepoHandle,
  name: string,
  opts?: RemoteGetUrlOpts & ExecOpts,
): Promise<string | undefined> {
  const { runner, context } = repoStateOf(repo);
  const args = ['remote', 'get-url'];

  if (opts?.push) {
    args.push('--push');
  }

  args.push(checkedOperand('remote.getUrl', 'name', name));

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

  return result.stdout.trim();
}

export async function remoteSetUrl(
  repo: RepoHandle,
  name: string,
  url: string,
  opts?: RemoteUrlOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  const args = ['remote', 'set-url'];

  if (opts?.push) {
    args.push('--push');
  }

  args.push(
    checkedOperand('remote.setUrl', 'name', name),
    checkedOperand('remote.setUrl', 'url', url),
  );

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

export async function remoteSetHead(
  repo: RepoHandle,
  remote: string,
  branch?: string,
  opts?: RemoteSetHeadOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  validateOptions('remoteSetHead', opts);
  validateInput(
    'remoteSetHead',
    {
      remote,
      operands: branch === undefined ? [remote] : [remote, branch],
      auto: opts?.auto,
      delete: opts?.delete,
    },
    'remote.setHead',
  );
  const args = ['remote', 'set-head'];

  if (opts?.auto) {
    args.push('--auto');
  } else if (opts?.delete) {
    args.push('--delete');
  }

  args.push(checkedOperand('remote.setHead', 'remote', remote));

  if (branch !== undefined && !opts?.auto && !opts?.delete) {
    args.push(
      checkedOperand(
        'remote.setHead',
        'branch',
        checkedOptionValue('remote.setHead', 'branch', branch),
      ),
    );
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

export async function remoteShow(
  repo: RepoHandle,
  remote: string,
  opts?: RemoteShowOpts & ExecOpts,
): Promise<string> {
  const { runner, context } = repoStateOf(repo);
  const args = ['remote', 'show'];

  if (opts?.noQuery) {
    args.push('-n');
  }

  args.push(checkedOperand('remote.show', 'remote', remote));

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  return result.stdout;
}

export async function remotePrune(
  repo: RepoHandle,
  remote: string,
  opts?: RemotePruneOpts & ExecOpts,
): Promise<string[]> {
  const { runner, context } = repoStateOf(repo);
  const args = ['remote', 'prune'];

  if (opts?.dryRun) {
    args.push('--dry-run');
  }

  args.push(checkedOperand('remote.prune', 'remote', remote));

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  // Parse pruned refs from output
  const pruned: string[] = [];
  for (const line of parseLines(result.stdout)) {
    // Output is like " * [pruned] origin/some-branch"
    const match = line.match(/\* \[pruned\] (.+)/);
    const ref = match?.[1];
    if (ref) {
      pruned.push(ref);
    }
  }

  return pruned;
}

export async function remoteUpdate(
  repo: RepoHandle,
  remotes?: string[],
  opts?: RemoteUpdateOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  const args = ['remote', 'update'];

  if (opts?.prune) {
    args.push('--prune');
  }

  if (remotes && remotes.length > 0) {
    args.push(...checkedOperands('remote.update', 'remotes', remotes));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

export async function remoteSetBranches(
  repo: RepoHandle,
  remote: string,
  branches: string[],
  opts?: RemoteSetBranchesOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  const args = ['remote', 'set-branches'];

  if (opts?.add) {
    args.push('--add');
  }

  args.push(
    checkedOperand('remote.setBranches', 'remote', remote),
    ...checkedOperands('remote.setBranches', 'branches', branches),
  );

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}
