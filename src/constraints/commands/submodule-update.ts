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
    kind: 'requires',
    when: present('filter'),
    required: [active('init')],
    origin: 'git',
    reason: 'Submodule update filtering requires initialization.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/submodule--helper.c',
  },
] as const satisfies readonly Constraint[];
