import type { Constraint } from '../model.js';
import { active, equal, git, present } from './helpers.js';

export const worktreeAddConstraints = [
  {
    id: 'worktreeAdd.branch-forceBranch-detach',
    kind: 'exclusive',
    keys: ['branch', 'forceBranch', 'detach'],
    origin: 'git',
    reason: 'Git accepts at most one of -b, -B and --detach.',
    source: git('builtin/worktree.c'),
  },
  {
    id: 'worktreeAdd.lockReason-lock',
    kind: 'requires',
    when: present('lockReason'),
    required: [active('lock')],
    origin: 'git',
    reason: 'Git requires --lock for --reason.',
    source: git('builtin/worktree.c'),
  },
  {
    id: 'worktreeAdd.detach-track',
    kind: 'exclusive',
    keys: ['detach', 'track'],
    origin: 'git',
    reason:
      '--track and --no-track only apply to a branch that -b creates; Git refuses them with --detach.',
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
    id: 'worktreeAdd.guessRemote-branch',
    kind: 'conflicts',
    when: equal('guessRemote', true),
    others: [present('branch'), present('forceBranch')],
    origin: 'type-git',
    reason:
      'Git reads --guess-remote only for the branch it names after the path. With -b or -B it ignores it and starts the new branch at HEAD, not at the same-named remote-tracking branch; leave guessRemote out and pass the remote-tracking branch as commitish instead.',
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
