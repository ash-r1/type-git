import type { ExecOpts } from '../core/types.js';

/** Every key of an options type, including the keys of each member of a union. */
type OptionKey<T> = T extends unknown ? keyof T : never;

/**
 * The keys of an options type, listed once so that the compiler reports a key missing from the
 * list: `optionKeys<SubmoduleOpts>({ init: true, ... })`.
 */
export function optionKeys<T>(keys: { [K in OptionKey<T>]-?: true }): readonly OptionKey<T>[] {
  return Object.keys(keys) as OptionKey<T>[];
}

/**
 * Keys no longer in the option type (Git's output for them cannot be returned typed) that are
 * still copied, so that validation refuses them when an untyped caller passes them.
 */
export function refusedKeys<T>(...keys: string[]): readonly OptionKey<T>[] {
  return keys as unknown as OptionKey<T>[];
}

/** The keys of {@link ExecOpts}. */
export const EXEC_OPTION_KEYS = optionKeys<ExecOpts>({
  signal: true,
  onProgress: true,
  onLfsProgress: true,
  env: true,
});

/**
 * A copy of an options object for functions that await between validating their options and
 * building the command: validation and argument building then read the same values, even when the
 * caller changes the object (or one of its arrays or dates) before the returned promise settles.
 *
 * Reads each listed key once, exactly as the function would read it directly, so getters of a
 * class instance and properties inherited from a prototype are kept, and nothing else is read.
 * Array values are copied one level deep, and `Date` values and the `env` object are copied; other
 * values, such as an `AbortSignal`, a callback or another nested object, are kept as they are.
 */
export function snapshotOptions<T extends object>(
  options: T | undefined,
  keys: readonly OptionKey<T>[],
): T | undefined {
  if (options === undefined || options === null) {
    return options;
  }
  const copy = Object.create(null) as Record<PropertyKey, unknown>;
  for (const key of keys) {
    const value = (options as Record<PropertyKey, unknown>)[key];
    if (value !== undefined) {
      copy[key] = Array.isArray(value)
        ? [...value]
        : value instanceof Date
          ? new Date(Date.prototype.getTime.call(value))
          : key === 'env' && typeof value === 'object' && value !== null
            ? // The call's variables, copied as a plain object (a value of another kind is kept, to
              // be refused where it is checked).
              { ...value }
            : value;
    }
  }
  return copy as T;
}
