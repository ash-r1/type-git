import type { Constraint } from '../model.js';
import { contract, git } from './helpers.js';

export const initConstraints = [
  {
    id: 'init.bare-separateGitDir',
    kind: 'exclusive',
    keys: ['bare', 'separateGitDir'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/init-db.c'),
  },
  {
    id: 'init.shared',
    kind: 'scalar',
    key: 'shared',
    parser: 'shared-permission',
    origin: 'git',
    reason:
      'Git reads --shared with git_config_perm: a sharing name, a Git boolean, or an octal mode ' +
      'that gives the owner read and write (0, 1 and 2 are the old names).',
    source: 'https://github.com/git/git/blob/v2.55.0/setup.c',
  },
  {
    id: 'init.initialBranch',
    kind: 'scalar',
    key: 'initialBranch',
    parser: 'initial-branch',
    origin: 'type-git',
    reason:
      'type-git restriction: Git checks refs/heads/<name> only after it has created the ' +
      'repository files, and ignores the name when it reinitializes; such a name is refused.',
    source: contract,
  },
  {
    id: 'init.refFormat',
    kind: 'value',
    key: 'refFormat',
    allowed: ['files', 'reftable'],
    origin: 'git',
    reason: 'Git knows only the files and reftable ref storage formats.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/init-db.c',
  },
] as const satisfies readonly Constraint[];
