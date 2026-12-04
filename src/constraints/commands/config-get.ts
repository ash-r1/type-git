import type { Constraint } from '../model.js';
import { git } from './helpers.js';

export const configGetConstraints = [
  {
    id: 'configGet.all-default',
    kind: 'exclusive',
    keys: ['all', 'default'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/config.c'),
  },
] as const satisfies readonly Constraint[];
