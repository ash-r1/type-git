import type { BareRepo, Repo, WorktreeRepo } from '../../src/core/repo.js';
import {
  branchCopy,
  branchCreate,
  branchCurrent,
  branchDelete,
  branchDeleteEx,
  branchList,
  branchRename,
  branchUnsetUpstream,
  diff,
  hasDiff,
  log,
  show,
  status,
  tagCreate,
  tagDelete,
  tagList,
  tagShow,
  worktreeAdd,
  worktreeList,
  worktreeLock,
  worktreeMove,
  worktreePrune,
  worktreeRemove,
  worktreeRepair,
  worktreeUnlock,
} from '../../src/index.js';
import {
  isAncestor,
  refExists,
  revListCount,
  symbolicRef,
} from '../../src/plumbing/index.js';
declare const bare: BareRepo;
declare const worktree: WorktreeRepo;
declare const dynamic: string;

// Reads and ref updates need no work tree.
// `git worktree` manages the linked worktrees of a bare repository too.
void worktreeList(bare);
void worktreeAdd(bare, '/p');
void worktreeLock(bare, '/p');
void worktreeUnlock(bare, '/p');
void worktreeMove(bare, '/a', '/b');
void worktreeRemove(bare, '/p');
void worktreePrune(bare);
void worktreeRepair(bare);
void log(bare);
void show(bare, 'HEAD');
void revListCount(bare, 'HEAD');
void branchList(bare);
void branchCurrent(bare);
void branchCreate(bare, 'topic');
void branchRename(bare, 'topic', 'other');
void branchCopy(bare, 'other', 'copy');
void branchUnsetUpstream(bare, 'other');
void branchDelete(bare, 'other');
void branchDeleteEx(bare, 'other');
void tagList(bare);
void tagCreate(bare, 'v1', { message: 'm' });
void tagShow(bare, 'v1');
void tagDelete(bare, 'v1');
void symbolicRef(bare, 'HEAD');
void refExists(bare, 'refs/heads/main');
void isAncestor(bare, 'HEAD~1', 'HEAD');
// @ts-expect-error status needs a work tree.
void status(bare);

// A bare diff compares a range, or the index with staged.
const range: Promise<string[]> = diff(bare, 'HEAD~1..HEAD', { nameOnly: true });
void diff(bare, 'main...topic');
void diff(bare, 'HEAD~1..');
void diff(bare, undefined, { staged: true });
void diff(bare, 'HEAD~1', { staged: true, mergeBase: true });
// A string that is not a literal is checked at run time.
void diff(bare, dynamic);
// @ts-expect-error One revision would be compared with the missing work tree.
void diff(bare, 'HEAD~1');
// @ts-expect-error Without a target, the work tree is compared with the index.
void diff(bare);
// @ts-expect-error mergeBase compares with the work tree unless staged.
void diff(bare, 'HEAD~1..HEAD', { mergeBase: true });
// @ts-expect-error Git refuses a range with staged.
void diff(bare, 'HEAD~1..HEAD', { staged: true, mergeBase: true });
void hasDiff(bare, 'HEAD~1..HEAD');
void diff(bare, 'HEAD^!');
void hasDiff(bare, 'HEAD^-2');
void diff(bare, 'HEAD', { staged: true });
// @ts-expect-error A lone .. is read as a path.
void diff(bare, '..');
// @ts-expect-error Git refuses a two-commit form with staged.
void diff(bare, 'HEAD^!', { staged: true });
// @ts-expect-error Git refuses a two-commit form with staged.
void hasDiff(bare, 'A...B', { staged: true });
void hasDiff(bare, undefined, { staged: true });
// @ts-expect-error One revision would be compared with the missing work tree.
void hasDiff(bare, 'HEAD~1');
// @ts-expect-error Without a target, the work tree is compared with the index.
void hasDiff(bare);
// A work tree diff keeps every form.
void diff(worktree);
void diff(worktree, 'HEAD~1');
void hasDiff(worktree);
void range;

// A handle of either kind takes the forms a bare repository takes.
declare const either: Repo;
void diff(either, 'A..B');
void diff(either, undefined, { staged: true });
void hasDiff(either, 'A..B');
void diff(bare, 'M^@');
