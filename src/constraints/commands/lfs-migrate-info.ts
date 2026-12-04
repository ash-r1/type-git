import type { Constraint } from '../model.js';

export const lfsMigrateInfoConstraints = [
  {
    id: 'lfsMigrateInfo.everything-includeRef',
    kind: 'forbid',
    when: [
      {
        key: 'everything',
        test: 'active',
      },
      {
        key: 'includeRef',
        test: 'nonempty',
      },
    ],
    origin: 'git',
    reason: 'Everything cannot be combined with explicit reference selection.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
  {
    id: 'lfsMigrateInfo.everything-excludeRef',
    kind: 'forbid',
    when: [
      {
        key: 'everything',
        test: 'active',
      },
      {
        key: 'excludeRef',
        test: 'nonempty',
      },
    ],
    origin: 'git',
    reason: 'Everything cannot be combined with explicit reference selection.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
  {
    id: 'lfsMigrateInfo.everything-refs',
    kind: 'forbid',
    when: [
      {
        key: 'everything',
        test: 'active',
      },
      {
        key: 'refs',
        test: 'nonempty',
      },
    ],
    origin: 'git',
    reason: 'Everything cannot be combined with explicit reference selection.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
  {
    id: 'lfsMigrateInfo.fixup-patterns',
    kind: 'conflicts',
    when: {
      key: 'fixup',
      test: 'active',
    },
    others: [
      {
        key: 'include',
        test: 'present',
      },
      {
        key: 'exclude',
        test: 'present',
      },
    ],
    origin: 'git',
    reason: 'Fixup infers patterns from attributes and rejects explicit include/exclude.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate_info.go',
  },
  {
    id: 'lfsMigrateInfo.fixup-pointers',
    kind: 'conflicts',
    when: {
      key: 'fixup',
      test: 'active',
    },
    others: [
      {
        key: 'pointers',
        test: 'equals',
        value: 'follow',
      },
      {
        key: 'pointers',
        test: 'equals',
        value: 'no-follow',
      },
    ],
    origin: 'git',
    reason: 'Fixup accepts only the ignore pointer mode.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate_info.go',
  },
] as const satisfies readonly Constraint[];
