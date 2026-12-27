// worktreeList(): the bare entry only with includeBare, and an unchanged ReturnType.
import type { BareWorktree, Repo, Worktree, WorktreeListOpts } from '../../src/index.js';
import { worktreeList } from '../../src/index.js';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
  ? true
  : false;
type Check<T extends true> = T;
declare const repo: Repo;
declare const flag: boolean;
declare const opts: WorktreeListOpts;

const plain = worktreeList(repo);
const empty = worktreeList(repo, {});
const withBare = worktreeList(repo, { includeBare: true });
const dynamic = worktreeList(repo, { includeBare: flag });
const typed = worktreeList(repo, opts);

export type WorktreeListResults = readonly [
  Check<Equal<Awaited<typeof plain>, Worktree[]>>,
  Check<Equal<Awaited<typeof empty>, Worktree[]>>,
  Check<Equal<Awaited<typeof withBare>, (Worktree | BareWorktree)[]>>,
  Check<Equal<Awaited<typeof dynamic>, (Worktree | BareWorktree)[]>>,
  Check<Equal<Awaited<typeof typed>, (Worktree | BareWorktree)[]>>,
  // A function type reads the last signature.
  Check<Equal<Awaited<ReturnType<typeof worktreeList>>, Worktree[]>>,
];
