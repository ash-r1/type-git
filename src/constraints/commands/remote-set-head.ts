import type { Constraint } from '../model.js';
import { git } from './helpers.js';

export const remoteSetHeadConstraints = [
  {
    id: 'remoteSetHead.auto-delete',
    kind: 'exclusive',
    keys: ['auto', 'delete'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/remote.c'),
  },
] as const satisfies readonly Constraint[];
