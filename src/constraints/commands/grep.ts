import type { Constraint } from '../model.js';
import { active, contract, git, present } from './helpers.js';

const sharedGrepConstraints = <const N extends 'grep' | 'grepFiles'>(command: N) =>
  [
    {
      id: `${command}.cached-untracked`,
      kind: 'exclusive',
      keys: ['cached', 'untracked'],
      origin: 'git',
      reason: 'Git refuses --cached with --untracked.',
      source: git('builtin/grep.c'),
    },
    {
      id: `${command}.revs-cached-untracked`,
      kind: 'exclusiveGroups',
      groups: [[{ key: 'revs', test: 'nonempty' }], [active('cached'), active('untracked')]],
      origin: 'git',
      reason: 'Git searches revisions or the index or untracked files, not two of them at once.',
      source: git('builtin/grep.c'),
    },
    {
      id: `${command}.recurseSubmodules-untracked`,
      kind: 'exclusive',
      keys: ['recurseSubmodules', 'untracked'],
      origin: 'git',
      reason: 'Git refuses --untracked with --recurse-submodules.',
      source: git('builtin/grep.c'),
    },
    {
      id: `${command}.excludeStandard-untracked`,
      kind: 'requires',
      when: present('excludeStandard'),
      required: [active('untracked')],
      origin: 'type-git',
      reason:
        'excludeStandard only changes which untracked files are searched, so it needs untracked.',
      source: contract,
    },
  ] as const satisfies readonly Constraint[];

export const grepConstraints = [
  ...sharedGrepConstraints('grep'),
  {
    id: 'grep.onlyMatching-invertMatch',
    kind: 'exclusive',
    keys: ['onlyMatching', 'invertMatch'],
    origin: 'type-git',
    reason: 'With invertMatch, the lines reported are the ones without a match to report alone.',
    source: contract,
  },
] as const satisfies readonly Constraint[];

/** grepFiles shares the rules of grep but has no onlyMatching. */
export const grepFilesConstraints = sharedGrepConstraints('grepFiles');
