import type { NormalizablePathLiteral } from '../../src/constraints/apply-directory-types.js';
import type { IdentLineLiteral } from '../../src/constraints/commit-ident-types.js';

type Assert<T extends true> = T;
type Refused<T extends false> = T;

// Template types with holes are nonliteral: their checks run at runtime.
export type IdentTemplate = Assert<IdentLineLiteral<`A <${string}`>>;
export type IdentString = Assert<IdentLineLiteral<string>>;
export type IdentValid = Assert<IdentLineLiteral<'A <a@example.test>'>>;
export type IdentRefused = Refused<IdentLineLiteral<'name'>>;
export type DirectoryTemplate = Assert<NormalizablePathLiteral<`../${string}`>>;
export type DirectoryString = Assert<NormalizablePathLiteral<string>>;
export type DirectoryValid = Assert<NormalizablePathLiteral<'a/../b'>>;
export type DirectoryRefused = Refused<NormalizablePathLiteral<'a/../..'>>;
