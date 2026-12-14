import { readFileSync } from 'node:fs';

/**
 * Read `test/fixtures/<file>` with fs rather than a JSON import. Vitest transforms and caches every
 * imported JSON module in its server process, and the fixtures together exceed the default heap
 * limit of Node.js 20 there. Pass the fixture's own type, such as
 * `typeof import('../../test/fixtures/<file>')`, which is erased at runtime.
 */
export function readJsonFixture<T>(file: string): T {
  return JSON.parse(readFileSync(new URL(`../fixtures/${file}`, import.meta.url), 'utf8')) as T;
}
