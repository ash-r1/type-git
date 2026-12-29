/**
 * Helpers for tests that make real Git translate its messages: a locale compiled into a
 * temporary `LOCPATH` (glibc does not translate under `C` or `C.UTF-8`) and a catalog of their
 * own for `GIT_TEXTDOMAINDIR`, so they need no installed translation.
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Whether CI asked for these tests to fail rather than skip when they cannot run. */
export const REQUIRE_LOCALEDEF = process.env.TYPE_GIT_REQUIRE_LOCALEDEF === 'true';

/**
 * Compiles `en_US.UTF-8` into a new temporary directory for `LOCPATH`, or returns `undefined`
 * when this is not Linux or `localedef` cannot build it. Any real locale works, as the catalog
 * the tests use is their own.
 */
export function compileLocale(): string | undefined {
  if (process.platform !== 'linux') {
    return undefined;
  }
  const locales = mkdtempSync(join(tmpdir(), 'type-git-locales-'));
  try {
    execFileSync('localedef', ['-i', 'en_US', '-f', 'UTF-8', join(locales, 'en_US.UTF-8')], {
      stdio: 'ignore',
    });
    return locales;
  } catch {
    rmSync(locales, { recursive: true, force: true });
    return undefined;
  }
}

/** A GNU gettext `.mo` file holding `messages` (no hash table, ids sorted). */
export function compileCatalog(messages: Record<string, string>): Buffer {
  const entries = Object.entries({
    '': 'Content-Type: text/plain; charset=UTF-8\n',
    ...messages,
  }).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const count = entries.length;
  const headerSize = 7 * 4;
  const stringsStart = headerSize + 2 * 8 * count;
  const ids = entries.map(([id]) => Buffer.from(id, 'utf8'));
  const strs = entries.map(([, str]) => Buffer.from(str, 'utf8'));
  const table = Buffer.alloc(stringsStart);
  table.writeUInt32LE(0x950412de, 0);
  table.writeUInt32LE(0, 4);
  table.writeUInt32LE(count, 8);
  table.writeUInt32LE(headerSize, 12);
  table.writeUInt32LE(headerSize + 8 * count, 16);
  table.writeUInt32LE(0, 20);
  table.writeUInt32LE(0, 24);
  const chunks: Buffer[] = [table];
  let offset = stringsStart;
  for (const [index, strings] of [ids, strs].entries()) {
    const base = headerSize + index * 8 * count;
    for (const [i, value] of strings.entries()) {
      table.writeUInt32LE(value.length, base + 8 * i);
      table.writeUInt32LE(offset, base + 8 * i + 4);
      chunks.push(value, Buffer.from([0]));
      offset += value.length + 1;
    }
  }
  return Buffer.concat(chunks);
}
