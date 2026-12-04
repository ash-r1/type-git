import type { Constraint } from '../model.js';
import { active, git } from './helpers.js';

export const switchConstraints = [
  {
    id: 'switch.create-forceCreate-detach-orphan',
    kind: 'exclusive',
    keys: ['create', 'forceCreate', 'detach', 'orphan'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/checkout.c'),
  },
  {
    id: 'switch.discard-merge',
    kind: 'exclusive',
    keys: ['discard', 'merge'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/checkout.c'),
  },
  {
    id: 'switch.force-merge',
    kind: 'exclusive',
    keys: ['force', 'merge'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/checkout.c'),
  },
  {
    id: 'switch.discard-conflict',
    kind: 'exclusive',
    keys: ['discard', 'conflict'],
    origin: 'git',
    reason: 'A conflict style implies --merge, which Git rejects with --discard-changes.',
    source: git('builtin/checkout.c'),
  },
  {
    id: 'switch.force-conflict',
    kind: 'exclusive',
    keys: ['force', 'conflict'],
    origin: 'git',
    reason: 'A conflict style implies --merge, which Git rejects with --force.',
    source: git('builtin/checkout.c'),
  },
  {
    id: 'switch.detach-track',
    kind: 'exclusive',
    keys: ['detach', 'track'],
    origin: 'git',
    reason: 'Git rejects tracking with --detach.',
    source: git('builtin/checkout.c'),
  },
  {
    id: 'switch.orphan-track',
    kind: 'exclusive',
    keys: ['orphan', 'track'],
    origin: 'git',
    reason: 'Git rejects tracking with --orphan.',
    source: git('builtin/checkout.c'),
  },
  {
    id: 'switch.startPoint',
    kind: 'requiresAny',
    when: { key: 'startPoint', test: 'nonempty' },
    choices: [active('create'), active('forceCreate')],
    origin: 'git',
    reason:
      'A start point is a second operand, which Git accepts only with -c or -C; --orphan takes no start point. An empty startPoint is refused at runtime, as Git rejects it.',
    source: git('builtin/checkout.c'),
  },
] as const satisfies readonly Constraint[];
