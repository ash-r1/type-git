import type { Constraint } from '../model.js';
import { active, contract, git, pathspecFileNulRequiresFile } from './helpers.js';

export const commitConstraints = [
  {
    id: 'commit.message-file-reuseMessage',
    kind: 'exclusive',
    keys: ['message', 'file', 'reuseMessage'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/commit.c'),
  },
  {
    id: 'commit.fixup-squash',
    kind: 'exclusive',
    keys: ['fixup', 'squash'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/commit.c'),
  },
  {
    id: 'commit.include-only-all',
    typedByOptionType: true, // CommitPathStates in src/core/repo.ts
    kind: 'exclusive',
    keys: ['include', 'only', 'all'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/commit.c'),
  },
  {
    id: 'commit.unsupported',
    kind: 'unsupported',
    keys: ['dryRun', 'reeditMessage'],
    removed: true,
    origin: 'type-git',
    reason:
      'dryRun prints status output instead of committing (use commitDryRun()); editor interaction is not supported.',
    source: contract,
  },
  {
    id: 'commit.fixup-message-source',
    kind: 'exclusive',
    keys: ['reuseMessage', 'file', 'fixup'],
    origin: 'git',
    reason: 'Git rejects combining these message sources.',
    source: git('builtin/commit.c'),
  },
  {
    id: 'commit.author-reset',
    kind: 'exclusive',
    keys: ['author', 'resetAuthor'],
    origin: 'git',
    reason: 'An explicit author cannot be combined with resetting authorship.',
    source: git('builtin/commit.c'),
  },
  {
    id: 'commit.all-pathspec-file',
    typedByOptionType: true, // CommitPathStates in src/core/repo.ts
    kind: 'exclusive',
    keys: ['all', 'pathspecFromFile'],
    origin: 'git',
    reason: 'Commit --all cannot use a pathspec file.',
    source: git('builtin/commit.c'),
  },
  // repo.commit refuses an empty fixup. It forwards an empty pathspecFromFile, which Git 2.43
  // cannot open and newer Git ignores, so it supplies no paths.
  {
    id: 'commit.include-paths',
    typedByOptionType: true, // CommitPathStates in src/core/repo.ts
    kind: 'requiresAny',
    when: active('include'),
    choices: [
      { key: 'paths', test: 'nonempty' },
      { key: 'pathspecFromFile', test: 'nonempty' },
    ],
    origin: 'git',
    reason: 'Git dies with "No paths with --include/--only does not make sense."',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/commit.c',
  },
  {
    id: 'commit.paths',
    typedByOptionType: true, // CommitPathStates in src/core/repo.ts
    kind: 'conflicts',
    when: { key: 'paths', test: 'nonempty' },
    others: [active('all'), { key: 'pathspecFromFile', test: 'nonempty' }],
    origin: 'git',
    reason:
      'Git refuses command-line paths with -a ("paths ... with -a does not make sense") and with a nonempty pathspec file.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/commit.c',
  },
  { ...pathspecFileNulRequiresFile('commit', 'builtin/commit.c'), typedByOptionType: true },
] as const satisfies readonly Constraint[];

/**
 * `commitDryRun()` runs `git commit --dry-run` with the options of `commit()` that choose what
 * would be committed, so Git refuses the same combinations of them.
 */
export const commitDryRunConstraints = [
  {
    id: 'commitDryRun.include-only-all',
    typedByOptionType: true, // CommitPathStates in src/core/repo.ts
    kind: 'exclusive',
    keys: ['include', 'only', 'all'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/commit.c'),
  },
  {
    id: 'commitDryRun.all-pathspec-file',
    typedByOptionType: true, // CommitPathStates in src/core/repo.ts
    kind: 'exclusive',
    keys: ['all', 'pathspecFromFile'],
    origin: 'git',
    reason: 'Commit --all cannot use a pathspec file.',
    source: git('builtin/commit.c'),
  },
  {
    id: 'commitDryRun.include-paths',
    typedByOptionType: true, // CommitPathStates in src/core/repo.ts
    kind: 'requiresAny',
    when: active('include'),
    choices: [
      { key: 'paths', test: 'nonempty' },
      { key: 'pathspecFromFile', test: 'nonempty' },
    ],
    origin: 'git',
    reason: 'Git dies with "No paths with --include/--only does not make sense."',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/commit.c',
  },
  {
    id: 'commitDryRun.paths',
    typedByOptionType: true, // CommitPathStates in src/core/repo.ts
    kind: 'conflicts',
    when: { key: 'paths', test: 'nonempty' },
    others: [active('all'), { key: 'pathspecFromFile', test: 'nonempty' }],
    origin: 'git',
    reason:
      'Git refuses command-line paths with -a ("paths ... with -a does not make sense") and with a nonempty pathspec file.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/commit.c',
  },
  { ...pathspecFileNulRequiresFile('commitDryRun', 'builtin/commit.c'), typedByOptionType: true },
] as const satisfies readonly Constraint[];
