// Template literal types whose text is not fixed are left to the runtime -o and --add-virtual-file checks.
import type { ArchiveOutputLiteral, ArchiveVirtualFileLiteral } from '../../src/constraints/archive-types.js';
type Check<T extends true> = T;
type Is<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
export type C = [
  Check<Is<ArchiveOutputLiteral<`out${string}`>, true>>,
  Check<Is<ArchiveOutputLiteral<string>, true>>,
  Check<Is<ArchiveOutputLiteral<'out'>, false>>,
  Check<Is<ArchiveOutputLiteral<'out.tar'>, false>>,
  Check<Is<ArchiveOutputLiteral<'out.zip'>, true>>,
  Check<Is<ArchiveOutputLiteral<`${string}.tar`>, true>>,
  Check<Is<ArchiveVirtualFileLiteral<`a${string}`>, true>>,
  Check<Is<ArchiveVirtualFileLiteral<'a'>, false>>,
  Check<Is<ArchiveVirtualFileLiteral<':b'>, false>>,
];
