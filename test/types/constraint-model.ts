import type { GitContext } from '../../src/core/context.js';
import * as tg from '../support/api.js';
import type { WorktreeRepo } from '../../src/core/repo.js';

export async function checkConstraintModel(git: GitContext, repo: WorktreeRepo, flag: boolean): Promise<void> {
  await tg.clone(git, 'source', 'destination', { alsoFilterSubmodules: true, filter: 'blob:none', recurseSubmodules: true });
  await tg.clone(git, 'source', 'destination', { alsoFilterSubmodules: false });
  await tg.clone(git, 'source', 'destination', { alsoFilterSubmodules: flag, filter: 'blob:none', recurseSubmodules: true });
  // @ts-expect-error Submodule filtering needs a filter, even with recursion enabled.
  await tg.clone(git, 'source', 'destination', { alsoFilterSubmodules: true, recurseSubmodules: true });
  // @ts-expect-error Explicit false does not satisfy the recursion prerequisite.
  await tg.clone(git, 'source', 'destination', { alsoFilterSubmodules: true, filter: 'blob:none', recurseSubmodules: false });
  // @ts-expect-error A recursive clone cannot use both reference kinds.
  await tg.clone(git, 'source', 'destination', { recurseSubmodules: true, reference: 'a', referenceIfAble: 'b' });
  await tg.clone(git, 'source', 'destination', { reference: 'a', referenceIfAble: 'b' });
  await tg.fetch(repo, { depth: 1, deepen: 0 });
  // @ts-expect-error Nonzero deepen cannot be combined with depth.
  await tg.fetch(repo, { depth: 1, deepen: 2 });
  await tg.push(repo, { remote: 'origin', deleteRefs: true, refspec: 'obsolete' });
  // @ts-expect-error Git reads the first positional word as the repository.
  await tg.push(repo, { deleteRefs: true, refspec: 'obsolete' });
  // @ts-expect-error repo.fetch reads the first positional word as the repository as well.
  await tg.fetch(repo, { refspec: 'main' });
  await tg.fetch(repo, { remote: 'origin', refspec: ['tag', 'v1'] });
  // @ts-expect-error repo.pull reads the first positional word as the repository too.
  await tg.pull(repo, { branch: 'main' });
  // @ts-expect-error Fetching from all remotes cannot name a repository.
  await tg.pull(repo, { all: true, remote: 'origin' });
  await tg.pull(repo, { remote: 'origin', branch: 'main' });
  // @ts-expect-error Deletion needs refs.
  await tg.push(repo, { deleteRefs: true });
  // @ts-expect-error Delete and bulk push modes conflict.
  await tg.push(repo, { deleteRefs: true, refspec: 'obsolete', tags: true });
  await tg.cherryPick(repo, [], { continue: true, cleanup: 'strip' });
  // @ts-expect-error Even the false rerere form is a command argument forbidden in control mode.
  await tg.cherryPick(repo, [], { continue: true, rerereAutoupdate: false });
  // @ts-expect-error Mainline is forbidden with sequencer control operations.
  await tg.revert(repo, [], { abort: true, mainline: 1 });
  // @ts-expect-error Git prints usage when a rebase action has any other argument.
  await tg.rebase(repo, { abort: true, quiet: true });
  await tg.rebase(repo, { abort: true });
  // @ts-expect-error Git merge control operations do not accept extra command arguments.
  await tg.merge(repo, '', { abort: true, ff: false });
  // @ts-expect-error Squash cannot be combined with explicitly disabling fast-forward.
  await tg.merge(repo, 'branch', { squash: true, ff: false });
  // @ts-expect-error The string form of no-ff has the same constraint.
  await tg.merge(repo, 'branch', { squash: true, ff: 'no' });
  // @ts-expect-error Orphan worktrees cannot disable checkout.
  await tg.worktreeAdd(repo, 'path', { orphan: true, checkout: false });
  // @ts-expect-error Git does not combine an explicit author and author reset.
  await tg.commit(repo, { author: 'Test <test@example.com>', resetAuthor: true });
  // @ts-expect-error Git does not combine file input and a fixup message source.
  await tg.commit(repo, { file: 'message', fixup: 'HEAD' });
  await tg.commit(repo, { message: 'extra', fixup: 'HEAD' });
  // @ts-expect-error repo.commit emits no paths, so include mode needs a pathspec file.
  await tg.commit(repo, { message: 'm', include: true });
  await tg.commit(repo, { message: 'm', include: true, pathspecFromFile: 'paths' });
  // Only mode without paths is a runtime check in repo.commit; see commitPaths.
  await tg.commit(repo, { message: 'm', only: true, amend: false });
  await tg.commit(repo, { message: 'm', only: true, allowEmpty: true });
  await tg.commit(repo, { message: 'm', only: true, amend: true });
  await tg.commit(repo, { message: 'm', only: true, pathspecFromFile: 'paths' });
  // An amend: fixup implies allowEmpty.
  await tg.commit(repo, { only: true, fixup: 'amend:HEAD' });
  await tg.diff(repo, undefined, { nameOnly: true, context: 2, patch: true, stat: true });
  // @ts-expect-error Git rejects these two name output modes, even though it accepts patches with either.
  await tg.diff(repo, undefined, { nameOnly: true, nameStatus: true });
}
