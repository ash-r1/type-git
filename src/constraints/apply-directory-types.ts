/** Tail-recursive, so long literal paths stay within the instantiation depth limit. */
type Components<
  V extends string,
  Parts extends string[] = [],
> = V extends `${infer Head}/${infer Rest}` ? Components<Rest, [...Parts, Head]> : [...Parts, V];
type Climb<Parts, Depth extends unknown[]> = Parts extends [infer Head, ...infer Rest]
  ? Head extends '' | '.'
    ? Climb<Rest, Depth>
    : Head extends '..'
      ? Depth extends [unknown, ...infer Shallower]
        ? Climb<Rest, Shallower>
        : false
      : Climb<Rest, [...Depth, unknown]>
  : true;

/** Literal form of normalizablePath: false when `..` climbs above the start of the path. */
export type NormalizablePathLiteral<V> = V extends string
  ? // `string` and template types with holes are nonliteral: their checks run at runtime.
    {} extends Record<V, unknown>
    ? true
    : V extends `${string}\\${string}`
      ? true
      : Climb<Components<V>, []>
  : true;
