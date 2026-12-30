import * as tg from '../support/api.js';
import type { WorktreeRepo } from '../../src/core/repo.js';

declare const repo: WorktreeRepo;
declare const dynamic: string;
declare const maybeEmpty: '' | 'HEAD';

export async function emptyRevisionOperands(): Promise<void> {
  // Omitting the target, or passing undefined, keeps `git reset` / `git diff`.
  await tg.reset(repo);
  await tg.reset(repo, undefined, { mode: 'soft' });
  await tg.diff(repo);
  await tg.diff(repo, undefined, { staged: true });
  await tg.diff(repo, undefined, { nameOnly: true });

  // Nonempty literals and plain strings compile (a plain string is checked at runtime).
  await tg.reset(repo, 'HEAD~1', { mode: 'hard' });
  await tg.reset(repo, dynamic);
  await tg.diff(repo, 'HEAD~1');
  await tg.diff(repo, dynamic, { nameOnly: true });
  const names: string[] = await tg.diff(repo, 'HEAD', { nameOnly: true });
  void names;

  // Git refuses an empty revision (`git reset ''`, `git diff ''` exit 128); omitting it would run
  // a different command, so the literal '' is a type error.
  // @ts-expect-error empty reset target
  await tg.reset(repo, '');
  // @ts-expect-error empty reset target with options
  await tg.reset(repo, '', { mode: 'hard' });
  // @ts-expect-error a union that admits '' is refused too
  await tg.reset(repo, maybeEmpty);
  // @ts-expect-error empty diff target
  await tg.diff(repo, '');
  // @ts-expect-error empty diff target with nameOnly
  await tg.diff(repo, '', { nameOnly: true });
  // @ts-expect-error a union that admits '' is refused with nameOnly too
  await tg.diff(repo, maybeEmpty, { nameOnly: true });
}

// A caller generic over the operand compiles like a plain string and relies on the runtime check;
// naming the type argument still works.
export async function genericCaller<S extends string>(target: S): Promise<void> {
  await tg.reset(repo, target);
  await tg.diff(repo, target, { nameOnly: true });
  await tg.reset<string>(repo, target);
  await tg.diff<string>(repo, target, { nameOnly: true });
}
