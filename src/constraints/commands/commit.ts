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
      'dryRun prints status output instead of committing (use raw()); editor interaction is not supported.',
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
    kind: 'exclusive',
    keys: ['all', 'pathspecFromFile'],
    origin: 'git',
    reason: 'Commit --all cannot use a pathspec file.',
    source: git('builtin/commit.c'),
  },
  // repo.commit emits no path operands and refuses an empty fixup. It forwards an empty
  // pathspecFromFile, which Git 2.43 cannot open and newer Git ignores, so it supplies no paths.
  {
    id: 'commit.include-paths',
    kind: 'requires',
    when: active('include'),
    required: [{ key: 'pathspecFromFile', test: 'nonempty' }],
    origin: 'git',
    reason: 'Include mode needs a pathspec file because repo.commit emits no paths.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/commit.c',
  },
  pathspecFileNulRequiresFile('commit', 'builtin/commit.c'),
] as const satisfies readonly Constraint[];
