import type { Constraint } from '../model.js';
import { lfs } from './helpers.js';

export const lfsPushConstraints = [
  {
    id: 'lfsPush.ref-objectId',
    kind: 'exclusive',
    keys: ['ref', 'objectId'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: lfs('push'),
  },
] as const satisfies readonly Constraint[];
