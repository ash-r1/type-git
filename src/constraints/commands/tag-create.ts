import type { Constraint } from '../model.js';

export const tagCreateConstraints = [
  {
    id: 'tagCreate.message-file',
    kind: 'exclusive',
    keys: ['message', 'file'],
    origin: 'git',
    reason: 'Tag messages cannot come from both -m and -F.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/tag.c',
  },
] as const satisfies readonly Constraint[];
