import type { WorktreeRepo } from '../../src/core/repo.js';

declare const repo: WorktreeRepo;
declare const dynamic: string;
declare const maybeEmpty: '' | 'HEAD';

export async function emptyRevisionOperands(): Promise<void> {
  // Omitting the target, or passing undefined, keeps `git reset` / `git diff`.
  await repo.reset();
  await repo.reset(undefined, { mode: 'soft' });
  await repo.diff();
  await repo.diff(undefined, { staged: true });
  await repo.diff(undefined, { nameOnly: true });

  // Nonempty literals and plain strings compile (a plain string is checked at runtime).
  await repo.reset('HEAD~1', { mode: 'hard' });
  await repo.reset(dynamic);
  await repo.diff('HEAD~1');
  await repo.diff(dynamic, { nameOnly: true });
  const names: string[] = await repo.diff('HEAD', { nameOnly: true });
  void names;

  // Git refuses an empty revision (`git reset ''`, `git diff ''` exit 128); omitting it would run
  // a different command, so the literal '' is a type error.
  // @ts-expect-error empty reset target
  await repo.reset('');
  // @ts-expect-error empty reset target with options
  await repo.reset('', { mode: 'hard' });
  // @ts-expect-error a union that admits '' is refused too
  await repo.reset(maybeEmpty);
  // @ts-expect-error empty diff target
  await repo.diff('');
  // @ts-expect-error empty diff target with nameOnly
  await repo.diff('', { nameOnly: true });
  // @ts-expect-error a union that admits '' is refused with nameOnly too
  await repo.diff(maybeEmpty, { nameOnly: true });
}

// An open type parameter cannot be proven nonempty; such a caller names the type argument and
// relies on the runtime check instead.
export async function genericCaller<S extends string>(target: S): Promise<void> {
  // @ts-expect-error an open type parameter may be ''
  await repo.reset(target);
  await repo.reset<string>(target);
  await repo.diff<string>(target, { nameOnly: true });
}
