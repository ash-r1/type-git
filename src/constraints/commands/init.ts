import type { Constraint } from '../model.js';
import { git } from './helpers.js';

export const initConstraints = [
  {
    id: 'init.bare-separateGitDir',
    kind: 'exclusive',
    keys: ['bare', 'separateGitDir'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/init-db.c'),
  },
] as const satisfies readonly Constraint[];
