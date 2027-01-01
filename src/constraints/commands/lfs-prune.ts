import type { Constraint } from '../model.js';
import { contract, lfs } from './helpers.js';

export const lfsPruneConstraints = [
  {
    id: 'lfsPrune.verifyRemote-noVerifyRemote',
    kind: 'exclusive',
    keys: ['verifyRemote', 'noVerifyRemote'],
    origin: 'git',
    reason: 'git lfs prune refuses --verify-remote with --no-verify-remote.',
    source: lfs('prune'),
  },
  {
    id: 'lfsPrune.dryRun-verbose',
    kind: 'exclusive',
    keys: ['dryRun', 'verbose'],
    origin: 'type-git',
    reason:
      'With --verbose, git lfs prune --dry-run prints no count of the objects it would prune, ' +
      'which lfsPrune returns.',
    source: contract,
  },
] as const satisfies readonly Constraint[];
