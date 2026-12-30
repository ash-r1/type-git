import type { Constraint } from '../model.js';
import { active, contract } from './helpers.js';

const source = 'https://github.com/git/git/blob/v2.56.1/builtin/ls-files.c';
const excludePattern = [
  { key: 'exclude', test: 'nonempty' },
  { key: 'excludeFrom', test: 'nonempty' },
  active('excludeStandard'),
] as const;

export const lsFilesConstraints = [
  {
    id: 'lsFiles.ignored-others-or-cached',
    kind: 'requiresAny',
    when: active('ignored'),
    choices: [active('others'), active('cached')],
    origin: 'git',
    reason:
      'Git 2.32 and later refuse --ignored without --others or --cached; earlier releases list the ignored tracked files, as with --cached.',
    source,
  },
  {
    id: 'lsFiles.ignored-exclude-pattern',
    kind: 'requiresAny',
    when: active('ignored'),
    choices: excludePattern,
    origin: 'git',
    reason:
      'Git refuses --ignored without an exclude pattern (exclude, excludeFrom or excludeStandard).',
    source,
  },
  {
    id: 'lsFiles.withTree-stage',
    kind: 'conflicts',
    when: { key: 'withTree', test: 'nonempty' },
    others: [active('stage'), active('unmerged')],
    origin: 'git',
    reason: 'Git refuses --with-tree together with --stage or --unmerged.',
    source,
  },
  {
    id: 'lsFiles.recurseSubmodules-mode',
    kind: 'conflicts',
    when: active('recurseSubmodules'),
    others: [
      active('deleted'),
      active('others'),
      active('unmerged'),
      active('killed'),
      active('modified'),
      { key: 'withTree', test: 'nonempty' },
      active('errorUnmatch'),
    ],
    origin: 'git',
    reason:
      'Git supports --recurse-submodules only for cached and staged files, and not with --error-unmatch or --with-tree.',
    source,
  },
  {
    id: 'lsFiles.stage-untracked',
    kind: 'conflicts',
    when: active('others'),
    others: [active('stage'), active('unmerged')],
    origin: 'type-git',
    reason:
      'Git prints untracked files without the mode, object and stage of an index entry, so a path that looks like that information could not be told apart from it; list them in separate calls.',
    source: contract,
  },
  {
    id: 'lsFiles.stage-killed',
    kind: 'conflicts',
    when: active('killed'),
    others: [active('stage'), active('unmerged')],
    origin: 'type-git',
    reason:
      'Git prints killed files without the mode, object and stage of an index entry, so a path that looks like that information could not be told apart from it; list them in separate calls.',
    source: contract,
  },

  {
    id: 'lsFiles.directory-others-or-killed',
    kind: 'requiresAny',
    when: active('directory'),
    choices: [active('others'), active('killed')],
    origin: 'type-git',
    reason:
      'directory changes only how untracked (others) and killed files are listed; Git ignores it without them.',
    source: contract,
  },
  {
    id: 'lsFiles.noEmptyDirectory-directory',
    kind: 'requiresAny',
    when: active('noEmptyDirectory'),
    choices: [active('directory')],
    origin: 'type-git',
    reason:
      'noEmptyDirectory changes only the directories that directory lists; Git ignores it without directory.',
    source: contract,
  },
] as const satisfies readonly Constraint[];
