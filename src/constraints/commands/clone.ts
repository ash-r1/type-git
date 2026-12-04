import type { Constraint } from '../model.js';
import { active, contract, git } from './helpers.js';

export const cloneConstraints = [
  {
    id: 'clone.filter-grammar',
    kind: 'scalar',
    key: 'filter',
    parser: 'object-filter-auto',
    origin: 'git',
    reason: 'The object filter must use a supported Git filter grammar.',
    source: 'https://github.com/git/git/blob/v2.55.0/list-objects-filter-options.c',
  },
  {
    id: 'clone.bare-separateGitDir',
    kind: 'exclusive',
    keys: ['bare', 'separateGitDir'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/clone.c'),
  },
  {
    id: 'clone.mirror-separateGitDir',
    kind: 'exclusive',
    keys: ['mirror', 'separateGitDir'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/clone.c'),
  },
  {
    id: 'clone.submodule-filter',
    kind: 'requires',
    when: active('alsoFilterSubmodules'),
    required: [active('filter'), active('recurseSubmodules')],
    origin: 'git',
    reason:
      'Explicit submodule filtering requires a filter and recursive submodule initialization.',
    source: git('builtin/clone.c'),
  },
  {
    id: 'clone.recursive-references',
    kind: 'forbid',
    when: [active('recurseSubmodules'), active('reference'), active('referenceIfAble')],
    origin: 'git',
    reason: 'Recursive clones cannot use both reference and referenceIfAble.',
    source: git('builtin/clone.c'),
  },
  {
    id: 'clone.origin-name',
    kind: 'scalar',
    key: 'origin',
    parser: 'remote-name',
    origin: 'git',
    reason:
      'The remote name must form a valid fetch refspec refs/heads/test:refs/remotes/<name>/test.',
    source: git('builtin/clone.c'),
  },
  {
    id: 'clone.depth',
    kind: 'integer',
    key: 'depth',
    min: Number.MIN_SAFE_INTEGER,
    origin: 'type-git',
    reason:
      'Numeric options use safe integers to avoid fractional truncation or loss of precision.',
    source: contract,
  },
  {
    id: 'clone.depth-range',
    kind: 'scalar',
    key: 'depth',
    parser: 'depth-initial',
    origin: 'git',
    reason: 'The final depth must be positive after Git converts it with atoi.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/clone.c',
  },
  {
    id: 'clone.jobs',
    kind: 'integer',
    key: 'jobs',
    min: Number.MIN_SAFE_INTEGER,
    origin: 'type-git',
    reason:
      'Numeric options use safe integers to avoid fractional truncation or loss of precision.',
    source: contract,
  },
] as const satisfies readonly Constraint[];
