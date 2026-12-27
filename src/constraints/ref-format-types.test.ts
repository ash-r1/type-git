import { describe, expect, it } from 'vitest';
import { refFilterAtomNames } from './ref-format.js';
import type { RefFilterAtomName } from './ref-format-types.js';

// Every RefFilterAtomName member, so that a missing or extra name fails one of the two checks.
const TYPED_NAMES = [
  'refname',
  'objecttype',
  'objectsize',
  'objectname',
  'deltabase',
  'tree',
  'parent',
  'numparent',
  'object',
  'type',
  'tag',
  'author',
  'authorname',
  'authoremail',
  'authordate',
  'committer',
  'committername',
  'committeremail',
  'committerdate',
  'tagger',
  'taggername',
  'taggeremail',
  'taggerdate',
  'creator',
  'creatordate',
  'describe',
  'subject',
  'body',
  'trailers',
  'contents',
  'signature',
  'raw',
  'upstream',
  'push',
  'symref',
  'flag',
  'HEAD',
  'color',
  'worktreepath',
  'align',
  'end',
  'if',
  'then',
  'else',
  'rest',
  'ahead-behind',
  'is-base',
] as const satisfies readonly RefFilterAtomName[];
const everyNameListed: [Exclude<RefFilterAtomName, (typeof TYPED_NAMES)[number]>] extends [never]
  ? true
  : false = true;

describe('RefFilterAtomName', () => {
  it('lists the atom names that the runtime parser knows', () => {
    expect(everyNameListed).toBe(true);
    expect([...TYPED_NAMES].sort()).toEqual([...refFilterAtomNames()].sort());
  });
});
