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
  {
    id: 'tagCreate.cleanup',
    kind: 'value',
    key: 'cleanup',
    allowed: ['strip', 'verbatim', 'whitespace'],
    // An empty cleanup is not passed to Git, so only an emitted mode is checked.
    guard: [{ key: 'cleanup', test: 'nonempty' }],
    origin: 'git',
    reason: 'git tag accepts only the strip, verbatim and whitespace cleanup modes.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/tag.c',
  },
] as const satisfies readonly Constraint[];
