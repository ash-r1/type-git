import type { Constraint } from '../model.js';
import { active, equal, git } from './helpers.js';

export const worktreeAddConstraints = [
  {
    id: 'worktreeAdd.branch-detach',
    kind: 'exclusive',
    keys: ['branch', 'detach'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/worktree.c'),
  },
  {
    id: 'worktreeAdd.detach-track',
    kind: 'exclusive',
    keys: ['detach', 'track'],
    origin: 'git',
    reason: '--track only applies to a branch that -b creates; Git refuses it with --detach.',
    source: git('builtin/worktree.c'),
  },
  {
    id: 'worktreeAdd.orphan-detach',
    kind: 'exclusive',
    keys: ['orphan', 'detach'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/worktree.c'),
  },
  {
    id: 'worktreeAdd.orphan-track',
    kind: 'exclusive',
    keys: ['orphan', 'track'],
    origin: 'git',
    reason: 'An orphan worktree cannot track another branch.',
    source: git('builtin/worktree.c'),
  },
  {
    id: 'worktreeAdd.orphan-commitish',
    kind: 'exclusive',
    keys: ['orphan', 'commitish'],
    origin: 'git',
    reason: 'An orphan worktree cannot take a commit-ish.',
    source: git('builtin/worktree.c'),
  },
  {
    id: 'worktreeAdd.orphan-no-checkout',
    kind: 'forbid',
    when: [active('orphan'), equal('checkout', false)],
    origin: 'git',
    reason: 'An orphan worktree cannot disable checkout.',
    source: git('builtin/worktree.c'),
  },
] as const satisfies readonly Constraint[];
