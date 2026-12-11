type GlobCharacter = '*' | '?' | '[' | ']';
type Separator = '/' | '\\';
type ParentComponent =
  | '..'
  | `..${Separator}${string}`
  | `${string}${Separator}..`
  | `${string}${Separator}..${Separator}${string}`;

/**
 * Literal form of sparseConeDirectoryWord: false for words that contain any of `*?[]` and no
 * `..` component. `string` and template types with holes are left to the runtime check.
 */
export type SparseConeDirectoryLiteral<V> = V extends string
  ? {} extends Record<V, unknown>
    ? true
    : V extends ParentComponent
      ? true
      : V extends `${string}${GlobCharacter}${string}`
        ? false
        : true
  : true;
