import type { Constraint } from '../model.js';
import { git } from './helpers.js';

export const cleanConstraints = [
  {
    id: 'clean.ignored-onlyIgnored',
    kind: 'exclusive',
    keys: ['ignored', 'onlyIgnored'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/clean.c'),
  },
] as const satisfies readonly Constraint[];
