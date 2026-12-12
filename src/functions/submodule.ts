import { checkedOperand, checkedOptionValue } from '../core/operands.js';
import type {
  SubmoduleAddOpts,
  SubmoduleDeinitOpts,
  SubmoduleForeachOpts,
  SubmoduleInfo,
  SubmoduleOpts,
  SubmoduleSetBranchOpts,
  SubmoduleStatusOpts,
  SubmoduleSummaryOpts,
  SubmoduleSyncOpts,
} from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf, type WorktreeRepoHandle } from '../internal/repo-state.js';
import { parseLines } from '../parsers/index.js';

export async function submoduleList(
  repo: WorktreeRepoHandle,
  opts?: ExecOpts,
): Promise<SubmoduleInfo[]> {
  const { runner, context } = repoStateOf(repo);
  const result = await runner.run(context, ['submodule', 'status'], {
    signal: opts?.signal,
  });

  if (result.exitCode !== 0) {
    return [];
  }

  const submodules: SubmoduleInfo[] = [];
  for (const line of parseLines(result.stdout)) {
    // Format: [+-U ]<sha1> <path> (<describe>)
    const match = line.match(/^[ +-U]?([a-f0-9]+) (.+?)(?: \((.+)\))?$/);
    if (match) {
      const commit = match[1];
      const path = match[2];
      if (commit === undefined || path === undefined) {
        continue;
      }
      // Get URL from .gitmodules
      const urlResult = await runner.run(
        context,
        ['config', '-f', '.gitmodules', '--get', `submodule.${path}.url`],
        { signal: opts?.signal },
      );
      const url = urlResult.exitCode === 0 ? urlResult.stdout.trim() : '';

      // Get branch if configured
      const branchResult = await runner.run(
        context,
        ['config', '-f', '.gitmodules', '--get', `submodule.${path}.branch`],
        { signal: opts?.signal },
      );
      const branch = branchResult.exitCode === 0 ? branchResult.stdout.trim() : undefined;

      submodules.push({
        name: path,
        path: path,
        url,
        branch,
        commit: commit,
      });
    }
  }

  return submodules;
}

export async function submoduleInit(
  repo: WorktreeRepoHandle,
  paths?: string[],
  opts?: ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  const args = ['submodule', 'init'];

  if (paths && paths.length > 0) {
    args.push('--', ...paths);
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

export async function submoduleUpdate(
  repo: WorktreeRepoHandle,
  opts?: SubmoduleOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  await runner.validateFilterOptions(context, 'submoduleUpdate', opts, {
    signal: opts?.signal,
  });
  const args = ['submodule', 'update'];

  if (opts?.init) {
    args.push('--init');
  }

  if (opts?.recursive) {
    args.push('--recursive');
  }

  if (opts?.remote) {
    args.push('--remote');
  }

  if (opts?.force) {
    args.push('--force');
  }

  // New options
  if (opts?.noFetch) {
    args.push('--no-fetch');
  }

  if (opts?.checkout) {
    args.push('--checkout');
  }

  if (opts?.merge) {
    args.push('--merge');
  }

  if (opts?.rebase) {
    args.push('--rebase');
  }

  if (opts?.recommendShallow) {
    args.push('--recommend-shallow');
  }

  // An empty reference is forwarded: `git submodule update --reference=` is accepted.
  if (opts?.reference !== undefined) {
    args.push(`--reference=${opts.reference}`);
  }

  if (opts?.singleBranch) {
    args.push('--single-branch');
  }

  if (opts?.filter !== undefined) {
    args.push(`--filter=${checkedOptionValue('submodule.update', 'filter', opts.filter)}`);
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

export async function submoduleAdd(
  repo: WorktreeRepoHandle,
  url: string,
  path: string,
  opts?: SubmoduleAddOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  const args = ['submodule', 'add'];

  if (opts?.branch !== undefined) {
    args.push('-b', checkedOptionValue('submodule.add', 'branch', opts.branch));
  }

  if (opts?.force) {
    args.push('--force');
  }

  if (opts?.name !== undefined) {
    args.push('--name', checkedOptionValue('submodule.add', 'name', opts.name));
  }

  if (opts?.reference !== undefined) {
    args.push('--reference', checkedOptionValue('submodule.add', 'reference', opts.reference));
  }

  if (opts?.depth !== undefined) {
    args.push('--depth', String(opts.depth));
  }

  args.push(
    checkedOperand('submodule.add', 'url', url),
    checkedOperand('submodule.add', 'path', path),
  );

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

export async function submoduleDeinit(
  repo: WorktreeRepoHandle,
  path: string,
  opts?: SubmoduleDeinitOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  const args = ['submodule', 'deinit'];

  if (opts?.force) {
    args.push('--force');
  }

  if (opts?.all) {
    args.push('--all');
  } else {
    args.push(checkedOperand('submodule.deinit', 'path', path));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

export async function submoduleStatus(
  repo: WorktreeRepoHandle,
  paths?: string[],
  opts?: SubmoduleStatusOpts & ExecOpts,
): Promise<string> {
  const { runner, context } = repoStateOf(repo);
  const args = ['submodule', 'status'];

  if (opts?.recursive) {
    args.push('--recursive');
  }

  if (paths && paths.length > 0) {
    args.push('--', ...paths);
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  return result.stdout;
}

export async function submoduleSummary(
  repo: WorktreeRepoHandle,
  opts?: SubmoduleSummaryOpts & ExecOpts,
): Promise<string> {
  const { runner, context } = repoStateOf(repo);
  const args = ['submodule', 'summary'];

  if (opts?.limit !== undefined) {
    args.push('-n', String(opts.limit));
  }

  if (opts?.files) {
    args.push('--files');
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  return result.stdout;
}

export async function submoduleForeach(
  repo: WorktreeRepoHandle,
  command: string,
  opts?: SubmoduleForeachOpts & ExecOpts,
): Promise<string> {
  const { runner, context } = repoStateOf(repo);
  const args = ['submodule', 'foreach'];

  if (opts?.recursive) {
    args.push('--recursive');
  }

  args.push(checkedOperand('submodule.foreach', 'command', command));

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  return result.stdout;
}

export async function submoduleSync(
  repo: WorktreeRepoHandle,
  paths?: string[],
  opts?: SubmoduleSyncOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  const args = ['submodule', 'sync'];

  if (opts?.recursive) {
    args.push('--recursive');
  }

  if (paths && paths.length > 0) {
    args.push('--', ...paths);
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

export async function submoduleAbsorbGitDirs(
  repo: WorktreeRepoHandle,
  opts?: ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  await runner.runOrThrow(context, ['submodule', 'absorbgitdirs'], {
    signal: opts?.signal,
  });
}

export async function submoduleSetBranch(
  repo: WorktreeRepoHandle,
  path: string,
  branch: string,
  opts?: SubmoduleSetBranchOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  const args = ['submodule', 'set-branch'];

  if (opts?.default) {
    args.push('--default');
  } else {
    args.push('--branch', branch);
  }

  args.push('--', path);

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

export async function submoduleSetUrl(
  repo: WorktreeRepoHandle,
  path: string,
  url: string,
  opts?: ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  await runner.runOrThrow(context, ['submodule', 'set-url', '--', path, url], {
    signal: opts?.signal,
  });
}
