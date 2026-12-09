type GlobCharacter = '*' | '?' | '[' | ']';

/** Literal form of sparseConeDirectoryWord: false for words that contain any of `*?[]`. */
export type SparseConeDirectoryLiteral<V> = V extends string
  ? string extends V
    ? true
    : V extends `${string}${GlobCharacter}${string}`
      ? false
      : true
  : true;
