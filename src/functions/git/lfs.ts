import type { GlobalLfsInstallOpts, GlobalLfsUninstallOpts } from '../../core/git.js';
import type { ExecOpts } from '../../core/types.js';
import { parseLfsVersion } from '../../internal/lfs-output.js';
import { type GitHandle, gitStateOf } from '../../internal/repo-state.js';

/**
 * Install Git LFS hooks globally
 */
export async function lfsInstall(
  git: GitHandle,
  opts?: GlobalLfsInstallOpts & ExecOpts,
): Promise<void> {
  const { runner } = gitStateOf(git);
  const args = ['lfs', 'install'];

  if (opts?.force) {
    args.push('--force');
  }

  if (opts?.system) {
    args.push('--system');
  }

  if (opts?.skipSmudge) {
    args.push('--skip-smudge');
  }

  if (opts?.skipRepo) {
    args.push('--skip-repo');
  }

  if (opts?.manual) {
    args.push('--manual');
  }

  await runner.runOrThrow({ type: 'global' }, args, {
    signal: opts?.signal,
  });
}

/**
 * Uninstall Git LFS hooks globally
 */
export async function lfsUninstall(
  git: GitHandle,
  opts?: GlobalLfsUninstallOpts & ExecOpts,
): Promise<void> {
  const { runner } = gitStateOf(git);
  const args = ['lfs', 'uninstall'];

  if (opts?.system) {
    args.push('--system');
  }

  if (opts?.skipRepo) {
    args.push('--skip-repo');
  }

  await runner.runOrThrow({ type: 'global' }, args, {
    signal: opts?.signal,
  });
}

/**
 * Get Git LFS version
 */
export async function lfsVersion(git: GitHandle, opts?: ExecOpts): Promise<string> {
  const { runner } = gitStateOf(git);
  const result = await runner.runOrThrow({ type: 'global' }, ['lfs', 'version'], {
    signal: opts?.signal,
  });

  return parseLfsVersion(result.stdout);
}
