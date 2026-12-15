import type { IdentLineLiteral } from '../../src/constraints/commit-ident-types.js';

type Check<T extends true> = T;
type Is<A, B extends boolean> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

export type IdentLineCases = [
  Check<Is<IdentLineLiteral<'A <a@example.test>'>, true>>,
  Check<Is<IdentLineLiteral<'<>'>, true>>,
  Check<Is<IdentLineLiteral<'<a> <b'>, true>>,
  Check<Is<IdentLineLiteral<'a>b<c>'>, true>>,
  Check<Is<IdentLineLiteral<''>, false>>,
  Check<Is<IdentLineLiteral<'bogus'>, false>>,
  Check<Is<IdentLineLiteral<'A <a'>, false>>,
  Check<Is<IdentLineLiteral<'a>b<c'>, false>>,
  Check<Is<IdentLineLiteral<string>, true>>,
  Check<Is<IdentLineLiteral<true>, true>>,
];
