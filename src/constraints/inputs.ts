import type { Constraint } from './model.js';

/** Constraints involving operands as well as options. Keys refer to normalized call input. */
export const INPUT_CONSTRAINTS = {
  lfsCheckout: [
    {
      id: 'lfsCheckout.conflict-path',
      kind: 'arity',
      key: 'patterns',
      min: 1,
      max: 1,
      when: { key: 'to', test: 'nonempty' },
      origin: 'git',
      reason: 'Conflict checkout requires exactly one object path.',
      source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_checkout.go',
    },
    {
      id: 'lfsCheckout.patterns',
      kind: 'eachScalar',
      key: 'patterns',
      single: true,
      parser: 'lfs-checkout-pattern',
      guard: [{ key: 'to', test: 'inactive' }],
      origin: 'git',
      reason:
        'git-lfs hands each operand to wildmatch as a path pattern, which panics on an unknown or ' +
        'unclosed character class or on a range or escape that ends a path component; such an ' +
        'operand fails in every directory.',
      source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_checkout.go',
    },
    {
      id: 'lfsCheckout.patterns-empty-destination',
      kind: 'eachScalar',
      key: 'patterns',
      single: true,
      parser: 'lfs-checkout-pattern',
      guard: [{ key: 'to', test: 'equals', value: '' }],
      origin: 'git',
      reason:
        'git-lfs hands each operand to wildmatch as a path pattern, which panics on an unknown or ' +
        'unclosed character class or on a range or escape that ends a path component; such an ' +
        'operand fails in every directory.',
      source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_checkout.go',
    },
  ],
  // repo.commit's fixup is a free string. These stay runtime checks:
  // modeling them in CommitOpts multiplies the compiler's work on every caller of the type.
  commitPaths: [
    {
      id: 'commit.only-paths',
      kind: 'requiresAny',
      when: { key: 'only', test: 'active' },
      choices: [
        { key: 'paths', test: 'nonempty' },
        { key: 'pathspecFromFile', test: 'nonempty' },
        { key: 'allowEmpty', test: 'active' },
        { key: 'amend', test: 'active' },
        { key: 'fixup', test: 'startsWith', value: 'amend:' },
      ],
      origin: 'git',
      reason: 'Only mode without paths requires allowEmpty, amend or an amend: fixup.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/commit.c',
    },
    {
      id: 'commit.reword-content',
      kind: 'conflicts',
      when: { key: 'fixup', test: 'startsWith', value: 'reword:' },
      others: [
        { key: 'include', test: 'active' },
        { key: 'only', test: 'active' },
        { key: 'all', test: 'active' },
        { key: 'paths', test: 'nonempty' },
      ],
      origin: 'git',
      reason: 'A reword: fixup cannot include changed files or paths.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/commit.c',
    },
    // Runtime checks: in CommitOpts these exceed the compiler's union budget.
    {
      id: 'commit.fixup-suboption',
      kind: 'scalar',
      key: 'fixup',
      parser: 'commit-fixup',
      origin: 'git',
      reason: 'A fixup suboption (letters before a colon) must be amend or reword.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/commit.c',
    },
    {
      id: 'commit.reset-author-amend-fixup',
      kind: 'forbid',
      when: [
        { key: 'resetAuthor', test: 'active' },
        { key: 'amend', test: 'active' },
        { key: 'fixup', test: 'nonempty' },
      ],
      origin: 'git',
      reason: 'With a fixup, amend reuses no message, so resetAuthor has nothing to reset.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/commit.c',
    },
    {
      id: 'commit.fixup-amend-message',
      kind: 'forbid',
      when: [
        { key: 'fixup', test: 'startsWith', value: 'amend:' },
        // repo.commit forwards an empty message as -m '', which Git refuses here too.
        { key: 'message', test: 'active' },
      ],
      origin: 'git',
      reason: 'An amend: fixup takes its message from the amended commit, not from a message.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/commit.c',
    },
    {
      id: 'commit.fixup-reword-message',
      kind: 'forbid',
      when: [
        { key: 'fixup', test: 'startsWith', value: 'reword:' },
        // repo.commit forwards an empty message as -m '', which Git refuses here too.
        { key: 'message', test: 'active' },
      ],
      origin: 'git',
      reason: 'A reword: fixup takes its message from the amended commit, not from a message.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/commit.c',
    },
    {
      id: 'commit.author-ident',
      kind: 'scalar',
      key: 'author',
      parser: 'commit-author',
      // An empty author is forwarded and Git matches it against existing authors, so the ident
      // parser skips it; dry runs return before determine_author_info.
      guard: [
        { key: 'author', test: 'nonempty' },
        { key: 'dryRun', test: 'inactive' },
      ],
      origin: 'git',
      reason: "An author containing '>' must be 'Name <email>' with a nonempty name.",
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/commit.c',
    },
    {
      id: 'commit.date',
      kind: 'scalar',
      key: 'date',
      parser: 'commit-date',
      // repo.commit refuses an empty date and converts a Date, which still needs a valid time.
      guard: [
        { key: 'date', test: 'present' },
        { key: 'date', test: 'notEquals', value: '' },
        { key: 'dryRun', test: 'inactive' },
      ],
      origin: 'git',
      reason: 'The date must be a Git date (parse_date or approxidate).',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/commit.c',
    },
  ],
  restorePaths: [
    {
      id: 'restore.paths',
      kind: 'requiresAny',
      when: { key: 'paths', test: 'lengthEquals', value: 0 },
      // An empty pathspecFromFile is forwarded but supplies no paths (Git 2.43 cannot open it and
      // newer Git ignores it), so it does not count.
      choices: [{ key: 'pathspecFromFile', test: 'nonempty' }],
      origin: 'git',
      reason: 'Restore without patch mode needs paths or a pathspec file.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/checkout.c',
    },
    {
      id: 'restore.source-empty',
      kind: 'forbid',
      when: [{ key: 'source', test: 'equals', value: '' }],
      origin: 'git',
      reason:
        'Git cannot resolve an empty --source tree-ish; omit source to restore from the index instead.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/checkout.c',
    },
  ],
  pathspec: [
    {
      id: 'pathspec.file-operands',
      kind: 'arity',
      key: 'paths',
      min: 0,
      max: 0,
      // An empty pathspecFromFile is forwarded but names no file (Git 2.43 cannot open it and newer
      // Git ignores it), so it does not count.
      when: { key: 'pathspecFromFile', test: 'nonempty' },
      origin: 'git',
      reason: 'Pathspec files cannot be combined with command-line pathspecs.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/add.c',
    },
    {
      id: 'pathspec.empty-pathspec',
      kind: 'forbid',
      when: [{ key: 'paths', test: 'includes', valueKey: 'emptyPathspec' }],
      origin: 'git',
      reason:
        'parse_pathspec rejects an empty pathspec; add, rm, path checkout and restore all pass their paths to it.',
      source: 'https://github.com/git/git/blob/v2.55.0/pathspec.c#L638-L642',
    },
  ],
  switchTarget: [
    {
      id: 'switch.empty-branch',
      kind: 'forbid',
      when: [{ key: 'branch', test: 'equals', value: '' }],
      origin: 'git',
      reason:
        'An empty switch target is never a valid reference or branch name, with or without create, force-create or orphan.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/checkout.c',
    },
    {
      id: 'switch.track-start-point',
      kind: 'scalar',
      key: 'branch',
      parser: 'track-start-point',
      guard: [
        { key: 'track', test: 'active' },
        { key: 'create', test: 'inactive' },
        { key: 'forceCreate', test: 'inactive' },
        { key: 'orphan', test: 'inactive' },
      ],
      origin: 'git',
      reason:
        "--track without create, forceCreate or orphan names the new branch after the first '/' of the target (after refs/ and remotes/), which must leave a nonempty name.",
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/checkout.c',
    },
  ],
  checkoutPaths: [
    {
      id: 'checkout.paths-required',
      kind: 'requiresAny',
      when: { key: 'paths', test: 'lengthEquals', value: 0 },
      choices: [{ key: 'pathspecFromFile', test: 'nonempty' }],
      origin: 'type-git',
      reason:
        'A path checkout needs paths or a nonempty pathspecFromFile: Git treats an empty file name as unset, and without either it switches branches instead (to source when given), or refuses ours, theirs and overlay as branch-switch options.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/checkout.c',
    },
  ],
  checkoutTarget: [
    {
      id: 'checkout.empty-target',
      kind: 'forbid',
      when: [{ key: 'target', test: 'equals', value: '' }],
      origin: 'git',
      reason:
        'An empty checkout target never resolves and is not a valid branch name, with or without createBranch, forceCreateBranch or orphan.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/checkout.c',
    },
    {
      id: 'checkout.track-start-point',
      kind: 'scalar',
      key: 'target',
      parser: 'track-start-point',
      guard: [
        { key: 'track', test: 'active' },
        { key: 'createBranch', test: 'inactive' },
        { key: 'forceCreateBranch', test: 'inactive' },
        { key: 'orphan', test: 'inactive' },
      ],
      origin: 'git',
      reason:
        "--track without createBranch, forceCreateBranch or orphan names the new branch after the first '/' of the target (after refs/ and remotes/), which must leave a nonempty valid branch name.",
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/checkout.c',
    },
  ],
  sequencerCommits: [
    {
      id: 'sequencer.commits-required',
      kind: 'forbid',
      when: [
        { key: 'control', test: 'inactive' },
        { key: 'commits', test: 'lengthEquals', value: 0 },
      ],
      origin: 'git',
      reason: 'cherry-pick and revert need a commit to replay; without one Git prints usage.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/revert.c',
    },
    {
      id: 'sequencer.empty-commit',
      kind: 'forbid',
      when: [{ key: 'commits', test: 'includes', valueKey: 'emptyCommit' }],
      origin: 'git',
      reason: 'Every commit is read as a revision, and an empty word is a bad revision.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/revert.c',
    },
  ],
  remoteAdd: [
    {
      id: 'remote.add-name',
      kind: 'scalar',
      key: 'name',
      parser: 'remote-name',
      origin: 'git',
      reason:
        'The name must pass valid_remote_name: refs/heads/test:refs/remotes/<name>/test must be a ' +
        'valid fetch refspec.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/remote.c',
    },
    {
      id: 'remote.add-fetch-track',
      kind: 'scalar',
      key: 'track',
      parser: 'remote-track-branch',
      guard: [{ key: 'fetch', test: 'active' }],
      origin: 'git',
      reason:
        'With fetch, the tracked branch must leave the written fetch refspec ' +
        '+refs/heads/<branch>:refs/remotes/<name>/<branch> parsable, or the fetch fails.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/remote.c',
    },
  ],
  remoteRename: [
    {
      id: 'remote.rename-new-name',
      kind: 'scalar',
      key: 'operands',
      parser: 'remote-rename-operands',
      origin: 'git',
      reason: 'A new name that differs from the old one must pass valid_remote_name.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/remote.c',
    },
  ],
  remoteSetHead: [
    {
      id: 'remote.set-head-branch',
      kind: 'scalar',
      key: 'operands',
      parser: 'remote-head-operands',
      guard: [
        { key: 'auto', test: 'inactive' },
        { key: 'delete', test: 'inactive' },
      ],
      origin: 'git',
      reason:
        'refs/remotes/<remote>/<branch> must pass check_refname_format; otherwise Git reports ' +
        'it as not a valid ref.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/remote.c',
    },
    {
      id: 'remote.set-head-auto',
      kind: 'scalar',
      key: 'remote',
      parser: 'remote-name',
      guard: [
        { key: 'auto', test: 'active' },
        { key: 'delete', test: 'inactive' },
      ],
      origin: 'git',
      reason:
        'With auto, refs/remotes/<remote>/<head> must pass check_refname_format, which needs a ' +
        'remote name that passes valid_remote_name.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/remote.c',
    },
    {
      id: 'remote.set-head-delete',
      kind: 'scalar',
      key: 'remote',
      parser: 'remote-head-delete',
      guard: [
        { key: 'delete', test: 'active' },
        { key: 'auto', test: 'inactive' },
      ],
      origin: 'git',
      reason:
        "Deleting refs/remotes/<remote>/HEAD needs a remote name without an empty, '.' or '..' " +
        'component.',
      source: 'https://github.com/git/git/blob/v2.55.0/builtin/remote.c',
    },
  ],
} as const satisfies Record<string, readonly Constraint[]>;

/** Operand equivalence classes include omitted, empty strings, empty lists, and multiple operands. */
export const INPUT_DOMAINS = {
  lfsCheckout: {
    to: [undefined, '', 'output'],
    patterns: [undefined, '', 'file', [], ['file'], ['a', 'b']],
  },
  commitPaths: {
    only: [undefined, false, true],
    include: [undefined, false, true],
    all: [undefined, false, true],
    allowEmpty: [undefined, false, true],
    amend: [undefined, false, true],
    pathspecFromFile: [undefined, '', 'paths'],
    paths: [undefined, [], ['file']],
    fixup: [undefined, '', 'HEAD', 'amend:HEAD', 'reword:HEAD', 'Amend:HEAD', 'x:HEAD'],
    message: [undefined, '', 'm'],
    resetAuthor: [undefined, false, true],
    author: [undefined, '', 'A <a@example.test>', 'nickname', 'x>'],
    date: [undefined, 'now', 'friday'],
    dryRun: [undefined, false, true],
  },
  pathspec: {
    pathspecFromFile: [undefined, '', 'paths'],
    paths: [[], [''], ['file'], ['file', ''], ['a', 'b']],
    emptyPathspec: [''],
  },
  restorePaths: {
    paths: [[], ['file']],
    pathspecFromFile: [undefined, '', 'paths'],
    source: [undefined, '', 'HEAD'],
  },
  checkoutPaths: {
    paths: [[], ['file']],
    pathspecFromFile: [undefined, '', 'paths'],
  },
  checkoutTarget: {
    target: ['', 'main', 'origin/main', 'origin/', 'refs/remotes/main'],
    track: [undefined, true],
    createBranch: [undefined, true],
    forceCreateBranch: [undefined, true],
    orphan: [undefined, true],
  },
  sequencerCommits: {
    control: [undefined, false, true],
    commits: [[], [''], ['HEAD'], ['HEAD', '']],
    emptyCommit: [''],
  },
  switchTarget: {
    branch: ['', 'main', 'origin/main', 'origin/', 'refs/remotes/main'],
    track: [undefined, true],
    create: [undefined, true],
    forceCreate: [undefined, true],
    orphan: [undefined, true],
  },
  remoteAdd: {
    name: ['', 'origin', 'a b', 'n/', 'o/x'],
    track: [undefined, '', 'main', '*', 'a:b'],
    fetch: [undefined, false, true],
  },
  remoteRename: {
    operands: [
      ['o', 'n'],
      ['o', ''],
      ['o', 'a b'],
      ['a b', 'a b'],
    ],
  },
  remoteSetHead: {
    remote: ['', 'o', 'a/./b'],
    operands: [['o'], ['o', 'main'], ['o', ''], ['o', 'a b']],
    auto: [undefined, true],
    delete: [undefined, true],
  },
} as const;
