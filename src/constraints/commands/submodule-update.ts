import type { Constraint } from '../model.js';
import { active, contract, present } from './helpers.js';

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
    min: 0,
    origin: 'type-git',
    reason:
      'Git ignores a negative depth when it clones a submodule but refuses it when it fetches into one, so the outcome would depend on the submodule state; 0 sets no depth.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/submodule--helper.c',
  },
  {
    id: 'submoduleUpdate.jobs',
    kind: 'integer',
    key: 'jobs',
    min: Number.MIN_SAFE_INTEGER,
    origin: 'type-git',
    reason:
      'Numeric options use safe integers to avoid fractional truncation or loss of precision.',
    source: contract,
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
