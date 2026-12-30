import type { BareRepo, WorktreeRepo } from '../../src/core/repo.js';
import type { GitContext } from '../../src/core/context.js';
import * as tg from '../support/api.js';

declare const repo: WorktreeRepo;
declare const bare: BareRepo;
declare const ctx: GitContext;
declare const dynamic: string;
declare const maybeEmpty: '' | 'main';

// Arguments Git refuses when they are empty in every repository: the literal '' (or a union
// holding it) is a type error, a plain string is checked when the function runs.
// Callers generic over the value compile, as with a plain string.
export async function genericCallers<S extends string, R extends string | undefined>(
  s: S,
  r: R,
): Promise<void> {
  await tg.show(repo, s);
  await tg.log(repo, { ref: r });
  await tg.log(repo, { ref: s, maxCount: 1 });
  await tg.branchDelete(repo, s);
}

export async function emptyLiteralArguments(): Promise<void> {
  await tg.show(repo, 'HEAD');
  await tg.show(repo, dynamic);
  // @ts-expect-error Git rejects an empty revision
  await tg.show(repo, '');
  // @ts-expect-error a union holding '' too
  await tg.show(repo, maybeEmpty);

  await tg.log(repo, { ref: 'main' });
  await tg.log(repo, { ref: dynamic, maxCount: 1 });
  await tg.log(repo, { ref: undefined });
  await tg.log(repo);
  // @ts-expect-error log ref
  await tg.log(repo, { ref: '' });
  // @ts-expect-error log ref, a union holding ''
  await tg.log(repo, { ref: maybeEmpty, maxCount: 1 });
  await tg.logLineRange(repo, '1,2:a.ts', { ref: 'HEAD^!' });
  await tg.logLineRange(repo, '1,2:a.ts', { ref: dynamic });
  // @ts-expect-error logLineRange ref
  await tg.logLineRange(repo, '1,2:a.ts', { ref: '' });

  await tg.merge(repo, 'feature');
  await tg.merge(repo, dynamic, { message: 'm' });
  await tg.merge(repo);
  // @ts-expect-error merge branch
  await tg.merge(repo, '');

  await tg.stashStore(repo, dynamic);
  // @ts-expect-error stashStore commit
  await tg.stashStore(repo, '');

  await tg.branchDelete(bare, 'main');
  await tg.branchDelete(repo, dynamic, { force: true });
  // @ts-expect-error branchDelete name
  await tg.branchDelete(repo, '');
  // @ts-expect-error branchDeleteEx name
  await tg.branchDeleteEx(bare, '');
  await tg.branchRename(repo, 'a', 'b');
  await tg.branchRename(repo, dynamic, 'b');
  // @ts-expect-error branchRename oldName
  await tg.branchRename(repo, '', 'b');
  await tg.branchCopy(repo, dynamic, 'b', { force: true });
  // @ts-expect-error branchCopy oldName
  await tg.branchCopy(repo, '', 'b');
  await tg.branchSetUpstream(repo, 'main', 'origin/main');
  await tg.branchSetUpstream(repo, dynamic, dynamic);
  // Git reads an empty branch as the current branch here (`--set-upstream-to=<upstream> ''`).
  await tg.branchSetUpstream(repo, '', 'origin/main');
  // @ts-expect-error branchSetUpstream upstream
  await tg.branchSetUpstream(repo, 'main', '');
  await tg.branchUnsetUpstream(repo, dynamic);
  // @ts-expect-error branchUnsetUpstream: Git would unset the current branch's upstream
  await tg.branchUnsetUpstream(repo, '');

  await tg.commit(repo, { fixup: 'HEAD' });
  await tg.commit(repo, { fixup: dynamic });
  // @ts-expect-error commit fixup
  await tg.commit(repo, { fixup: '' });

  const created: WorktreeRepo = await tg.init(ctx, dynamic);
  const createdBare: BareRepo = await tg.init(ctx, '/tmp/b', { bare: true });
  void created;
  void createdBare;
  // @ts-expect-error init path
  await tg.init(ctx, '');
  // @ts-expect-error init path, bare
  await tg.init(ctx, '', { bare: true });
}
