/** Nonliteral string types, such as `out${string}`, are left to the runtime check. */
type Nonliteral<V extends string> = {} extends Record<V, unknown> ? true : false;

/** Literal form of validArchiveVirtualFile; quoted paths are checked at runtime only. */
export type ArchiveVirtualFileLiteral<V> = V extends string
  ? Nonliteral<V> extends true
    ? true
    : V extends `"${string}`
      ? true
      : V extends `${infer Path}:${string}`
        ? Path extends ''
          ? false
          : true
        : false
  : true;

type NoDotAfterFirst<V extends string> = V extends `${infer _First}${infer Rest}`
  ? Rest extends `${string}.${string}`
    ? false
    : true
  : true;

/** Literal form of archiveOutputLeavesFormatOpen: false for -o names that can only mean tar. */
export type ArchiveOutputLiteral<V> = V extends string
  ? Nonliteral<V> extends true
    ? true
    : V extends `${string}.tar`
      ? false
      : NoDotAfterFirst<V> extends true
        ? false
        : true
  : true;
