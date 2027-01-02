/**
 * `init` for tests that run on every supported Git: Git before 2.28 has no `--initial-branch`,
 * so there the repository is created without it and `HEAD` is then pointed at the branch, as a
 * caller on such a Git would do. `init` itself runs one Git process and leaves that to the caller.
 */
import { init } from '../../src/functions/git/init.js';
import { raw } from '../../src/functions/repository.js';
import { gitAtLeast } from './git-version.js';

export const initRepo = (async (ctx, path, opts) => {
  const branch = opts?.initialBranch;
  if (branch === undefined || branch === '' || gitAtLeast(2, 28)) {
    return await init(ctx, path, opts);
  }
  const { initialBranch: _, ...rest } = opts ?? {};
  const repo = await init(ctx, path, rest);
  await raw(repo, ['symbolic-ref', 'HEAD', `refs/heads/${branch}`]);
  return repo;
}) as typeof init;
