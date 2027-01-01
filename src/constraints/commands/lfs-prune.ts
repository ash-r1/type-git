import type { Constraint } from '../model.js';
import { lfs } from './helpers.js';

export const lfsPruneConstraints = [
  {
    id: 'lfsPrune.verifyRemote-noVerifyRemote',
    kind: 'exclusive',
    keys: ['verifyRemote', 'noVerifyRemote'],
    origin: 'git',
    reason: 'git lfs prune refuses --verify-remote with --no-verify-remote.',
    source: lfs('prune'),
  },
] as const satisfies readonly Constraint[];
