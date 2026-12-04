import type { Constraint } from '../model.js';
import { lfs } from './helpers.js';

export const lfsPullConstraints = [
  {
    id: 'lfsPull.unsupported',
    kind: 'unsupported',
    keys: ['ref'],
    origin: 'git',
    reason: 'These options are absent from the command syntax.',
    source: lfs('pull'),
  },
] as const satisfies readonly Constraint[];
