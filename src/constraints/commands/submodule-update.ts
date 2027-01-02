import type { Constraint } from '../model.js';
import { active, present } from './helpers.js';

export const submoduleUpdateConstraints = [
  {
    id: 'submoduleUpdate.filter-grammar',
    kind: 'scalar',
    key: 'filter',
    parser: 'object-filter',
    origin: 'git',
    reason: 'The object filter must use a supported Git filter grammar.',
    source: 'https://github.com/git/git/blob/v2.55.0/list-objects-filter-options.c',
  },
  {
    id: 'submoduleUpdate.filter-init',
    kind: 'requiresAny',
    when: present('filter'),
    choices: [active('init'), active('requireInit')],
    origin: 'git',
    reason: 'Submodule update filtering requires initialization; --require-init implies --init.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/submodule--helper.c',
  },
  {
    id: 'submoduleUpdate.depth',
    kind: 'integer',
    key: 'depth',
    min: 1,
    max: 2147483647,
    origin: 'type-git',
    reason:
      'A depth below 1 behaves differently across Git versions and submodule states: Git 2.36+ ignores 0 and a negative depth when cloning, older Git refuses them, and fetching refuses a negative depth.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/submodule--helper.c',
  },
  {
    id: 'submoduleUpdate.jobs',
    kind: 'integer',
    key: 'jobs',
    min: 1,
    max: 2147483647,
    origin: 'git',
    reason:
      'Since Git 2.39, --jobs=0 aborts with a BUG and a negative count fails; only the submodule.fetchJobs config maps 0 to the CPU count.',
    source: 'https://github.com/git/git/blob/v2.55.0/run-command.c',
  },
  {
    id: 'submoduleUpdate.refFormat',
    kind: 'value',
    key: 'refFormat',
    allowed: ['files', 'reftable'],
    origin: 'git',
    reason: 'Git accepts only the files and reftable ref storage formats.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/submodule--helper.c',
  },
] as const satisfies readonly Constraint[];
