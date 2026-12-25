import type { Constraint } from '../model.js';

export const lfsMigrateImportConstraints = [
  {
    id: 'lfsMigrateImport.above-filters',
    kind: 'conflicts',
    // --no-rewrite returns before git-lfs reads --above.
    guard: [{ key: 'noRewrite', test: 'inactive' }],
    when: { key: 'above', test: 'bytesPositive' },
    others: [
      { key: 'include', test: 'present' },
      { key: 'exclude', test: 'present' },
      { key: 'fixup', test: 'active' },
    ],
    origin: 'git',
    reason:
      'Positive size thresholds cannot be combined with explicit filters or fixup when rewriting history.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate_import.go',
  },
  {
    id: 'lfsMigrateImport.everything-includeRef',
    kind: 'forbid',
    when: [
      {
        key: 'noRewrite',
        test: 'inactive',
      },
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
    id: 'lfsMigrateImport.everything-excludeRef',
    kind: 'forbid',
    when: [
      {
        key: 'noRewrite',
        test: 'inactive',
      },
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
    id: 'lfsMigrateImport.everything-refs',
    kind: 'forbid',
    when: [
      {
        key: 'noRewrite',
        test: 'inactive',
      },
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
    id: 'lfsMigrateImport.unknown-options',
    kind: 'unsupported',
    keys: ['object', 'top', 'unit', 'pointers'],
    removed: true,
    origin: 'git',
    reason: 'These options do not exist for migrate import.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
  {
    id: 'lfsMigrateImport.no-rewrite-fixup',
    kind: 'exclusive',
    keys: ['noRewrite', 'fixup'],
    origin: 'git',
    reason: 'No-rewrite and fixup cannot be combined.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate_import.go',
  },
  {
    id: 'lfsMigrateImport.files',
    kind: 'requires',
    when: {
      key: 'noRewrite',
      test: 'active',
    },
    required: [
      {
        key: 'files',
        test: 'nonempty',
      },
    ],
    origin: 'git',
    reason: 'No-rewrite requires one or more positional files.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate_import.go',
  },
  {
    id: 'lfsMigrateImport.file-mode',
    kind: 'requires',
    when: {
      key: 'files',
      test: 'nonempty',
    },
    required: [
      {
        key: 'noRewrite',
        test: 'active',
      },
    ],
    origin: 'type-git',
    reason: 'The files property denotes no-rewrite paths; use refs to select history.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate_import.go',
  },
  {
    id: 'lfsMigrateImport.refs-mode',
    kind: 'conflicts',
    when: {
      key: 'noRewrite',
      test: 'active',
    },
    others: [
      {
        key: 'refs',
        test: 'nonempty',
      },
    ],
    origin: 'type-git',
    reason: 'No-rewrite operands are files; use the files property in this mode.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate_import.go',
  },
  {
    id: 'lfsMigrateImport.fixup-patterns',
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
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate_import.go',
  },
  {
    id: 'lfsMigrateImport.above',
    kind: 'scalar',
    key: 'above',
    parser: 'lfs-bytes',
    // --no-rewrite returns before git-lfs reads --above.
    guard: [{ key: 'noRewrite', test: 'inactive' }],
    origin: 'git',
    reason:
      'git-lfs reads --above with humanize.ParseBytes: a decimal number with optional commas and ' +
      'one dot, then an optional byte unit, below 2^64 bytes.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/tools/humanize/humanize.go',
  },
  {
    id: 'lfsMigrateImport.ref',
    kind: 'eachScalar',
    key: 'refs',
    single: true,
    parser: 'lfs-migrate-ref',
    guard: [{ key: 'noRewrite', test: 'inactive' }],
    origin: 'git',
    reason:
      'includeExcludeRefs panics on an empty reference name and resolves ^ as the empty name, ' +
      'which never resolves; a name made only of carets never resolves either.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
  {
    id: 'lfsMigrateImport.ref-word',
    kind: 'eachScalar',
    key: 'refs',
    single: true,
    parser: 'lfs-migrate-ref-word',
    guard: [{ key: 'noRewrite', test: 'inactive' }],
    origin: 'type-git',
    reason:
      'git-lfs passes each reference name to git rev-parse and git rev-list --stdin, which read ' +
      'a leading dash as an option.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
  {
    id: 'lfsMigrateImport.includeRef-csv',
    kind: 'eachScalar',
    key: 'includeRef',
    single: true,
    parser: 'pflag-csv',
    // pflag reads the value while it parses the flags, before cobra looks at --help.
    beforeHelp: true,
    origin: 'git',
    reason:
      'pflag reads each --include-ref and --exclude-ref value as one CSV record, which refuses a ' +
      'stray double quote, an unclosed quoted field and a value made only of line ends.',
    source: 'https://github.com/spf13/pflag/blob/v1.0.9/string_slice.go',
  },
  {
    id: 'lfsMigrateImport.includeRef-word',
    kind: 'eachScalar',
    key: 'includeRef',
    single: true,
    parser: 'lfs-migrate-ref-list-word',
    // Applied with --no-rewrite too, which never reads it: a guard per rule would make the
    // option type too complex for TypeScript.
    origin: 'type-git',
    reason:
      'git-lfs writes each --include-ref and --exclude-ref field to git rev-list --stdin without ' +
      'resolving it, where a leading dash is read as an option and a line end starts another line.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
  {
    id: 'lfsMigrateImport.excludeRef-csv',
    kind: 'eachScalar',
    key: 'excludeRef',
    single: true,
    parser: 'pflag-csv',
    // pflag reads the value while it parses the flags, before cobra looks at --help.
    beforeHelp: true,
    origin: 'git',
    reason:
      'pflag reads each --include-ref and --exclude-ref value as one CSV record, which refuses a ' +
      'stray double quote, an unclosed quoted field and a value made only of line ends.',
    source: 'https://github.com/spf13/pflag/blob/v1.0.9/string_slice.go',
  },
  {
    id: 'lfsMigrateImport.excludeRef-word',
    kind: 'eachScalar',
    key: 'excludeRef',
    single: true,
    parser: 'lfs-migrate-ref-list-word',
    // Applied with --no-rewrite too, which never reads it: a guard per rule would make the
    // option type too complex for TypeScript.
    origin: 'type-git',
    reason:
      'git-lfs writes each --include-ref and --exclude-ref field to git rev-list --stdin without ' +
      'resolving it, where a leading dash is read as an option and a line end starts another line.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
  {
    id: 'lfsMigrateImport.include-patterns',
    kind: 'eachScalar',
    key: 'include',
    single: true,
    parser: 'lfs-wildmatch-patterns',
    // --no-rewrite returns before git-lfs builds the path filter.
    guard: [{ key: 'noRewrite', test: 'inactive' }],
    origin: 'git',
    reason:
      'git-lfs builds a wildmatch pattern from each comma-separated pattern, which panics on an ' +
      'unknown or unclosed character class or on a range or escape that ends a path component.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/filepathfilter/filepathfilter.go',
  },
  {
    id: 'lfsMigrateImport.exclude-patterns',
    kind: 'eachScalar',
    key: 'exclude',
    single: true,
    parser: 'lfs-wildmatch-patterns',
    // --no-rewrite returns before git-lfs builds the path filter.
    guard: [{ key: 'noRewrite', test: 'inactive' }],
    origin: 'git',
    reason:
      'git-lfs builds a wildmatch pattern from each comma-separated pattern, which panics on an ' +
      'unknown or unclosed character class or on a range or escape that ends a path component.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/filepathfilter/filepathfilter.go',
  },
] as const satisfies readonly Constraint[];
