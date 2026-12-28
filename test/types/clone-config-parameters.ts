// Literal clone --config parameters are checked as validCloneConfigParameters and
// validCloneConfigRemoteName read them at runtime. Git 2.56.1 refuses the refused parameters here,
// for example "fatal: bad boolean config value 'maybe' for 'clone.rejectshallow'", "error: invalid
// key: a.1b" and "fatal: 'a b' is not a valid remote name".
import type { CheckedCommandArguments } from '../../src/commands/types.js';

type Check<T extends true> = T;
type Accepted<A extends readonly unknown[]> = [A] extends [CheckedCommandArguments<'clone', A>]
  ? true
  : false;
type Refused<A extends readonly unknown[]> = Accepted<A> extends false ? true : false;
type S = { readonly operand: '../origin.git' };

export type CloneConfigCases = readonly [
  Check<Refused<readonly [readonly ['-c', 'Clone.RejectShallow=maybe'], S]>>,
  Check<Accepted<readonly [readonly ['-c', 'clone.rejectShallow=yes'], S]>>,
  Check<Accepted<readonly [readonly ['-c', 'clone.rejectShallow'], S]>>,
  Check<Refused<readonly [readonly ['-c', 'a.1b=x'], S]>>,
  Check<Accepted<readonly [readonly ['-c', 'a.b1=x'], S]>>,
  Check<Refused<readonly [readonly ['-c', 'clone.defaultRemoteName'], S]>>,
  Check<Refused<readonly [readonly ['-c', 'clone.defaultRemoteName=a b'], S]>>,
  Check<Accepted<readonly [readonly ['-c', 'clone.defaultRemoteName=up'], S]>>,
  Check<Accepted<readonly [readonly ['--origin', 'up'], readonly ['-c', 'clone.defaultRemoteName=a b'], S]>>,
  Check<Accepted<readonly [readonly ['-c', 'clone.defaultRemoteName=a b'], readonly ['-c', 'clone.defaultRemoteName=up'], S]>>,
  Check<Refused<readonly [readonly ['-c', 'clone.defaultRemoteName=up'], readonly ['-c', 'clone.defaultRemoteName=a b'], S]>>,
  Check<Accepted<readonly [readonly ['-c', 'core.x.y.Z=1'], S]>>,
  Check<Accepted<readonly [readonly ['-c', 'clone.x.defaultRemoteName'], S]>>,
  Check<Accepted<readonly [readonly ['-c', 'user.name=a=b'], S]>>,
  Check<Refused<readonly [readonly ['-c', '.x'], S]>>,
  Check<Refused<readonly [readonly ['-c', 'clone.filterSubmodules=maybe'], readonly ['-c', 'clone.defaultRemoteName=a b'], S]>>,
  Check<Refused<readonly [readonly ['--origin', 'a b'], readonly ['--no-origin'], readonly ['-c', 'clone.defaultRemoteName=a b'], S]>>,
  Check<Accepted<readonly [readonly ['--origin', 'a b'], readonly ['--no-origin'], readonly ['-c', 'clone.defaultRemoteName=up'], S]>>,
  Check<Accepted<readonly [readonly ['-c', 'clone.defaultRemoteName=unknown'], S]>>,
];

export type CloneConfigTemplateCases = readonly [
  Check<Refused<readonly [readonly ['-c', `noDot=${string}`], S]>>,
  Check<Refused<readonly [readonly ['-c', `=${string}`], S]>>,
  Check<Accepted<readonly [readonly ['-c', `user.name=${string}`], S]>>,
  Check<Accepted<readonly [readonly ['-c', `${string}=x`], S]>>,
  Check<Accepted<readonly [readonly ['-c', `clone.defaultRemoteName=${string}`], S]>>,
];
