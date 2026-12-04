import type { Constraint } from '../model.js';
import { active, git } from './helpers.js';

export const checkoutBranchConstraints = [
  {
    id: 'checkoutBranch.createBranch-forceCreateBranch-detach-orphan',
    kind: 'exclusive',
    keys: ['createBranch', 'forceCreateBranch', 'detach', 'orphan'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/checkout.c'),
  },
  {
    id: 'checkoutBranch.force-merge',
    kind: 'exclusive',
    keys: ['force', 'merge'],
    origin: 'git',
    reason: 'Git rejects --force with --merge.',
    source: git('builtin/checkout.c'),
  },
  {
    id: 'checkoutBranch.force-conflict',
    kind: 'exclusive',
    keys: ['force', 'conflict'],
    origin: 'git',
    reason: 'A conflict style implies --merge, which Git rejects with --force.',
    source: git('builtin/checkout.c'),
  },
  {
    id: 'checkoutBranch.detach-track',
    kind: 'exclusive',
    keys: ['detach', 'track'],
    origin: 'git',
    reason: 'Git rejects tracking with --detach.',
    source: git('builtin/checkout.c'),
  },
  {
    id: 'checkoutBranch.orphan-track',
    kind: 'exclusive',
    keys: ['orphan', 'track'],
    origin: 'git',
    reason: 'Git rejects tracking with --orphan.',
    source: git('builtin/checkout.c'),
  },
  {
    id: 'checkoutBranch.startPoint',
    kind: 'requiresAny',
    when: { key: 'startPoint', test: 'nonempty' },
    choices: [active('createBranch'), active('forceCreateBranch'), active('orphan')],
    origin: 'type-git',
    reason:
      'A start point names where a new branch starts. Without -b, -B or --orphan, Git reads the second operand as a path and checks it out of the target instead of switching; use checkout(paths, { source }) for that. An empty startPoint is refused at runtime, as Git rejects it.',
    source: git('builtin/checkout.c'),
  },
] as const satisfies readonly Constraint[];
