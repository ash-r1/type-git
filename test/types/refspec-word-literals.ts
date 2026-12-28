// Literal refspec words of fetch, pull and push are checked as parse_refspec reads them, as at
// runtime (validRefspec). Git 2.56.1 refuses the refused words here with "fatal: invalid refspec".
// A pattern (with '*') and a negative refspec other than '^' alone or one with ':' stay runtime.
import type { CheckedCommandArguments, GitCommandName } from '../../src/commands/types.js';

type Check<T extends true> = T;
type Accepted<C extends GitCommandName, A extends readonly unknown[]> = [A] extends [
  CheckedCommandArguments<C, A>,
]
  ? true
  : false;
type Refused<C extends GitCommandName, A extends readonly unknown[]> =
  Accepted<C, A> extends false ? true : false;
type O<S extends string> = { readonly operand: S };

export type FetchRefspecCases = readonly [
  Check<Refused<'fetch', readonly [O<'origin'>, O<'bad name'>]>>,
  Check<Refused<'fetch', readonly [O<'origin'>, O<'main:a..b'>]>>,
  Check<Refused<'fetch', readonly [O<'origin'>, O<'^'>]>>,
  Check<Refused<'fetch', readonly [O<'origin'>, O<'main' | 'bad name'>]>>,
  Check<Refused<'pull', readonly [O<'origin'>, O<'bad name'>]>>,
  Check<Accepted<'fetch', readonly [O<'origin'>, O<'main'>]>>,
  Check<Accepted<'fetch', readonly [O<'origin'>, O<'main:refs/remotes/origin/main'>]>>,
  Check<Accepted<'fetch', readonly [O<'origin'>, O<''>]>>,
  Check<Accepted<'fetch', readonly [O<'origin'>, O<':'>]>>,
  Check<Accepted<'fetch', readonly [O<'origin'>, O<'main:'>]>>,
  Check<Accepted<'fetch', readonly [O<'origin'>, O<'@'>]>>,
  Check<Accepted<'fetch', readonly [O<'origin'>, O<'+refs/heads/*:refs/remotes/origin/*'>]>>,
  Check<Accepted<'fetch', readonly [O<'origin'>, O<'^refs/heads/x'>]>>,
  Check<Accepted<'fetch', readonly [O<'origin'>, O<'tag'>, O<'v1'>]>>,
  // The first word names the repository, not a refspec.
  Check<Accepted<'fetch', readonly [O<'bad name'>]>>,
  Check<Accepted<'pull', readonly [O<'origin'>, O<'main'>]>>,
];

export type PushRefspecCases = readonly [
  Check<Refused<'push', readonly [O<'origin'>, O<''>]>>,
  Check<Refused<'push', readonly [O<'origin'>, O<'main:'>]>>,
  Check<Refused<'push', readonly [O<'origin'>, O<'main~1'>]>>,
  Check<Accepted<'push', readonly [O<'origin'>, O<'main'>]>>,
  Check<Accepted<'push', readonly [O<'origin'>, O<':'>]>>,
  Check<Accepted<'push', readonly [O<'origin'>, O<':refs/heads/x'>]>>,
  Check<Accepted<'push', readonly [O<'origin'>, O<'main~1:refs/heads/x'>]>>,
  Check<Accepted<'push', readonly [O<'origin'>, O<'@'>]>>,
  Check<Accepted<'push', readonly [readonly ['--delete'], O<'origin'>, O<'x'>]>>,
];
