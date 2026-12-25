import type { Constraint } from '../model.js';
import { active } from './helpers.js';

export const lfsCheckoutConstraints = [
  {
    id: 'lfsCheckout.stage',
    kind: 'exclusive',
    keys: ['base', 'ours', 'theirs'],
    origin: 'git',
    reason: 'Select at most one conflict stage.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_checkout.go',
  },
  {
    id: 'lfsCheckout.destination-stage',
    kind: 'requiresAny',
    when: { key: 'to', test: 'nonempty' },
    choices: [active('base'), active('ours'), active('theirs')],
    origin: 'git',
    reason: 'A conflict destination requires a conflict stage.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_checkout.go',
  },
  {
    id: 'lfsCheckout.base-destination',
    kind: 'requires',
    when: active('base'),
    required: [{ key: 'to', test: 'nonempty' }],
    origin: 'git',
    reason: 'A conflict stage requires a nonempty destination.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_checkout.go',
  },
  {
    id: 'lfsCheckout.ours-destination',
    kind: 'requires',
    when: active('ours'),
    required: [{ key: 'to', test: 'nonempty' }],
    origin: 'git',
    reason: 'A conflict stage requires a nonempty destination.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_checkout.go',
  },
  {
    id: 'lfsCheckout.theirs-destination',
    kind: 'requires',
    when: active('theirs'),
    required: [{ key: 'to', test: 'nonempty' }],
    origin: 'git',
    reason: 'A conflict stage requires a nonempty destination.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_checkout.go',
  },
  {
    id: 'lfsCheckout.unknown-options',
    kind: 'unsupported',
    keys: ['include', 'exclude'],
    removed: true,
    origin: 'git',
    reason: 'LFS checkout has no include/exclude options; use positional patterns.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_checkout.go',
  },
] as const satisfies readonly Constraint[];
