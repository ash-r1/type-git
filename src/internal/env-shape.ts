/**
 * Shape checks for the environment options (`inheritEnv`, and string arrays such as
 * `pathPrefix`), kept out of the public entry points.
 */

import type { EnvInheritance } from '../core/env.js';
import { GitArgumentError } from '../core/types.js';

/** The names in `value`, which must be an array of strings, as a new array. */
export function checkedNames(value: unknown, what: string): string[] {
  // The copy is checked, since `every` skips the holes of a sparse array that a copy fills.
  const names: unknown[] = Array.isArray(value) ? [...value] : [];
  if (!(Array.isArray(value) && names.every((name) => typeof name === 'string'))) {
    throw new GitArgumentError(`${what} must be an array of strings`);
  }
  return names as string[];
}

/**
 * Check an `inheritEnv` value and return a copy of it, so that a later change to the caller's
 * array or object has no effect. A value of another shape is refused with `GitArgumentError`
 * rather than read as the default allowlist.
 */
export function checkedEnvInheritance(value: unknown): EnvInheritance | undefined {
  if (value === undefined || typeof value === 'boolean' || typeof value === 'function') {
    return value as EnvInheritance | undefined;
  }
  if (Array.isArray(value)) {
    return checkedNames(value, 'inheritEnv');
  }
  // Any other plain object is read for add and remove, including a class instance or a plain
  // object made in another realm (a vm context), whose prototype is not this realm's
  // Object.prototype. A Map, Set, Date or boxed value is refused rather than read as `{}`.
  if (
    typeof value !== 'object' ||
    value === null ||
    Object.prototype.toString.call(value) !== '[object Object]'
  ) {
    throw new GitArgumentError(
      'inheritEnv must be a boolean, an array of names, { add, remove } or a function',
    );
  }
  const unknown = Object.keys(value as object).find((name) => name !== 'add' && name !== 'remove');
  if (unknown !== undefined) {
    throw new GitArgumentError(`inheritEnv has an unknown key: ${unknown} (use add or remove)`);
  }
  const { add, remove } = value as Record<string, unknown>;
  return {
    ...(add === undefined ? {} : { add: checkedNames(add, 'inheritEnv.add') }),
    ...(remove === undefined ? {} : { remove: checkedNames(remove, 'inheritEnv.remove') }),
  };
}
