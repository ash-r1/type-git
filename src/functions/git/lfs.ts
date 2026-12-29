import type { GitContext } from '../../core/context.js';
import type { GlobalLfsInstallOpts, GlobalLfsUninstallOpts } from '../../core/git.js';
import type { ExecOpts } from '../../core/types.js';
import { parseLfsVersion } from '../../internal/lfs-output.js';
import { contextRunner } from '../../internal/repo-state.js';

/**
 * Install Git LFS hooks globally
 *
 * Wraps: `git lfs install`
 *
 * Sets up the clean and smudge filters under the name "lfs" in the
 * global Git config (~/.gitconfig) or system config (/etc/gitconfig).
 *
 * @example
 * ```typescript
 * // Install globally (to ~/.gitconfig)
 * await lfs.globalLfsInstall(ctx);
 *
 * // Install system-wide (to /etc/gitconfig)
 * await lfs.globalLfsInstall(ctx, { system: true });
 *
 * // Install with skip-smudge (manual LFS pull required)
 * await lfs.globalLfsInstall(ctx, { skipSmudge: true });
 * ```
 */
export async function globalLfsInstall(
  ctx: GitContext,
  opts?: GlobalLfsInstallOpts & ExecOpts,
): Promise<void> {
  const runner = contextRunner(ctx).forCall(opts?.env);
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
 *
 * Wraps: `git lfs uninstall`
 *
 * Removes the clean and smudge filters from global or system config.
 *
 * @example
 * ```typescript
 * // Uninstall from global config
 * await lfs.globalLfsUninstall(ctx);
 *
 * // Uninstall from system config
 * await lfs.globalLfsUninstall(ctx, { system: true });
 * ```
 */
export async function globalLfsUninstall(
  ctx: GitContext,
  opts?: GlobalLfsUninstallOpts & ExecOpts,
): Promise<void> {
  const runner = contextRunner(ctx).forCall(opts?.env);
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
 *
 * Wraps: `git lfs version`
 *
 * @returns The version number (e.g. "3.4.0" for "git-lfs/3.4.0 (GitHub; linux amd64; go 1.21.1)"),
 *   as `lfs.lfsVersion(repo)` returns it
 */
export async function lfsVersionInContext(ctx: GitContext, opts?: ExecOpts): Promise<string> {
  const runner = contextRunner(ctx).forCall(opts?.env);
  const result = await runner.runOrThrow({ type: 'global' }, ['lfs', 'version'], {
    signal: opts?.signal,
  });

  return parseLfsVersion(result.stdout);
}
