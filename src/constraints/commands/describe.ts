import type { Constraint } from '../model.js';
import { active, contract, present } from './helpers.js';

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
      'Git hands --contains to name-rev and ignores long, dirty, broken, abbrev, candidates, exactMatch, firstParent and tags there (lightweight tags are always used).',
    source: contract,
  },
  {
    id: 'describe.contains-all-match',
    kind: 'forbid',
    when: [active('contains'), active('all'), { key: 'match', test: 'nonempty' }],
    origin: 'type-git',
    reason:
      'Git before 2.55 ignores match with contains and all; refused on every release so that the result does not depend on the Git version.',
    source: contract,
  },
  {
    id: 'describe.contains-all-exclude',
    kind: 'forbid',
    when: [active('contains'), active('all'), { key: 'exclude', test: 'nonempty' }],
    origin: 'type-git',
    reason:
      'Git before 2.55 ignores exclude with contains and all; refused on every release so that the result does not depend on the Git version.',
    source: contract,
  },
] as const satisfies readonly Constraint[];
