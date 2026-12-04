import type { Constraint } from '../model.js';
import { equal, present } from './helpers.js';

export const remoteAddConstraints = [
  {
    id: 'remoteAdd.push-mirror-track',
    kind: 'conflicts',
    when: equal('mirror', 'push'),
    others: [present('track')],
    origin: 'git',
    reason: 'Tracking branches is only supported for fetch mirrors.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/remote.c',
  },
] as const satisfies readonly Constraint[];
