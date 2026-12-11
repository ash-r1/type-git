// Template literal types whose text is not fixed are left to the runtime reflog and sparse-checkout checks.
import type {
  ReflogSelectorLiteral,
  ReflogWriteOperandsLiteral,
} from '../../src/constraints/refname-types.js';
import type { SparseConeDirectoryLiteral } from '../../src/constraints/sparse-checkout-types.js';
type Check<T extends true> = T;
type Is<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Oid = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
export type C = [
  Check<Is<ReflogSelectorLiteral<`HEAD${string}`>, true>>,
  Check<Is<ReflogSelectorLiteral<string>, true>>,
  Check<Is<ReflogSelectorLiteral<'HEAD'>, false>>,
  Check<Is<ReflogSelectorLiteral<'HEAD@{0}'>, true>>,
  Check<Is<ReflogSelectorLiteral<'@{0}'>, false>>,
  Check<Is<ReflogWriteOperandsLiteral<['HEAD', `a${string}`, Oid, 'm']>, true>>,
  Check<Is<ReflogWriteOperandsLiteral<['HEAD', 'xyz', Oid, 'm']>, false>>,
  Check<Is<ReflogWriteOperandsLiteral<['HEAD', Oid, Oid, 'm']>, true>>,
  Check<Is<SparseConeDirectoryLiteral<`d*r${string}`>, true>>,
  Check<Is<SparseConeDirectoryLiteral<'d*r/dir'>, false>>,
  Check<Is<SparseConeDirectoryLiteral<'d*r/..'>, true>>,
  Check<Is<SparseConeDirectoryLiteral<'d*r\\..'>, true>>,
  Check<Is<SparseConeDirectoryLiteral<'dir'>, true>>,
];
