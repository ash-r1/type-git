/** Variables that would point Git at another repository than the working directory's. */
export const REPOSITORY_ENV = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_COMMON_DIR',
  'GIT_NAMESPACE',
  'GIT_PREFIX',
];

/**
 * A copy of `env` without the variables that select a repository, for a test that runs `git`
 * directly in a temporary repository (Git's documentation asks the same of hooks).
 */
export function withoutRepositoryEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const copy = { ...env };
  for (const name of REPOSITORY_ENV) {
    delete copy[name];
  }
  return copy;
}
