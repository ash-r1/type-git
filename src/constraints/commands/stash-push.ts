import type { Constraint } from '../model.js';
import { active, pathspecFileNulRequiresFile, present } from './helpers.js';

export const stashPushConstraints = [
  {
    id: 'stashPush.staged',
    kind: 'conflicts',
    when: active('staged'),
    others: [active('includeUntracked'), active('all'), present('pathspecFromFile')],
    origin: 'git',
    reason: 'Staged-only stash rejects untracked files, all files, and pathspec files.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/stash.c',
  },
  {
    id: 'stashPush.pathspec',
    kind: 'conflicts',
    when: present('pathspecFromFile'),
    others: [{ key: 'paths', test: 'nonempty' }],
    origin: 'git',
    reason: 'Pathspec files cannot be combined with command-line pathspecs.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/stash.c',
  },
  pathspecFileNulRequiresFile('stashPush', 'builtin/stash.c'),
] as const satisfies readonly Constraint[];
