import type { Constraint } from '../model.js';
import { contract } from './helpers.js';

export const stashShowConstraints = [
  {
    id: 'stashShow.includeUntracked-onlyUntracked',
    kind: 'exclusive',
    keys: ['includeUntracked', 'onlyUntracked'],
    origin: 'type-git',
    reason:
      'Git lets the later of --include-untracked and --only-untracked win; an option object has no order.',
    source: contract,
  },
] as const satisfies readonly Constraint[];
