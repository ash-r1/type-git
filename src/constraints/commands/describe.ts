import type { Constraint } from '../model.js';
import { active, git } from './helpers.js';

export const describeConstraints = [
  {
    id: 'describe.contains-long',
    kind: 'conflicts',
    when: active('contains'),
    others: [active('long')],
    origin: 'type-git',
    reason:
      'With --contains Git prints a name-rev name (v1.0~2), which has no tag, distance and object name for long to read apart; Git ignores --long there.',
    source: git('builtin/describe.c'),
  },
] as const satisfies readonly Constraint[];
