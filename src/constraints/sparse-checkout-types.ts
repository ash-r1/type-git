type GlobCharacter = '*' | '?' | '[' | ']';
type ParentComponent = '..' | `../${string}` | `${string}/..` | `${string}/../${string}`;

/**
 * Literal form of sparseConeDirectoryWord: false for words that contain any of `*?[]` and no
 * `..` component.
 */
export type SparseConeDirectoryLiteral<V> = V extends string
  ? string extends V
    ? true
    : V extends ParentComponent
      ? true
      : V extends `${string}${GlobCharacter}${string}`
        ? false
        : true
  : true;
