import type { Constraint } from '../model.js';
import { active, contract, git, present } from './helpers.js';

export const describeConstraints = [
  {
    id: 'describe.contains-describe-options',
    kind: 'exclusiveGroups',
    groups: [
      [active('contains')],
      [
        active('long'),
        active('dirty'),
        active('broken'),
        present('abbrev'),
        present('candidates'),
        active('exactMatch'),
        active('firstParent'),
        active('tags'),
      ],
    ],
    origin: 'type-git',
    reason:
      'Git hands --contains to name-rev and ignores these options there (lightweight tags are always used).',
    source: contract,
  },
  {
    id: 'describe.contains-all-match',
    kind: 'forbid',
    when: [active('contains'), active('all'), { key: 'match', test: 'nonempty' }],
    origin: 'type-git',
    reason: 'Git before 2.56 ignores match with contains and all.',
    source: contract,
  },
  {
    id: 'describe.contains-all-exclude',
    kind: 'forbid',
    when: [active('contains'), active('all'), { key: 'exclude', test: 'nonempty' }],
    origin: 'type-git',
    reason: 'Git before 2.56 ignores exclude with contains and all.',
    source: contract,
  },
  {
    id: 'describe.abbrev-zero-long',
    kind: 'forbid',
    when: [{ key: 'abbrev', test: 'equals', value: 0 }, active('long')],
    origin: 'git',
    reason: 'Git refuses --abbrev=0 with --long.',
    source: git('builtin/describe.c'),
  },
] as const satisfies readonly Constraint[];
