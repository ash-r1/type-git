/**
 * Program lookup for the adapters whose spawn goes through libuv (Node and Bun).
 *
 * On Windows, libuv looks a program name without a directory up in the child's working directory
 * before the directories of `PATH`. type-git runs Git with the repository as that directory, so the
 * Node and Bun adapters resolve a bare name against `PATH` alone before they spawn it, the way
 * libuv would without that first step. Deno does not look in the working directory and does not
 * use this.
 */
import { statSync } from 'node:fs';
import { win32 } from 'node:path';
import process from 'node:process';

/** The host platform, read once: a test that stubs process.platform does not change the lookup. */
const HOST_PLATFORM = process.platform;

/** Whether `path` names an existing regular file. */
function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/**
 * The key among the case variants of `name` in `env` that Node passes on to the child: Node sorts
 * the keys and keeps the first of each case-insensitive group, before it drops undefined values.
 */
function firstVariant(env: Record<string, string | undefined>, name: string): string | undefined {
  return Object.keys(env)
    .filter((key) => key.toUpperCase() === name)
    .sort()[0];
}

/**
 * The `PATH` value the child searches: the variant the child receives, or the parent's `PATH`
 * when the child receives none, as libuv falls back to it.
 */
function searchPathOf(env: Record<string, string | undefined>): string {
  const key = firstVariant(env, 'PATH');
  const value = key === undefined ? undefined : env[key];
  if (value !== undefined) {
    return value;
  }
  const parentKey = firstVariant(process.env, 'PATH');
  return (parentKey === undefined ? undefined : process.env[parentKey]) ?? '';
}

/**
 * The directories of a Windows `PATH` value, split the way libuv's search_path does: an entry
 * that starts with `"` or `'` runs to the matching quote before the next `;` is looked for, and
 * one leading and one trailing quote character are removed. Empty entries are left out; libuv
 * skips a zero-length entry, and an entry that is empty only once its quotes are removed (which
 * libuv would read as the working directory) is left out too.
 */
export function searchPathEntries(path: string): string[] {
  const entries: string[] = [];
  let start = 0;
  while (start <= path.length) {
    let end = start;
    const quote = path[start];
    if (quote === '"' || quote === "'") {
      const close = path.indexOf(quote, start + 1);
      end = close === -1 ? path.length : close;
    }
    const separator = path.indexOf(';', end);
    end = separator === -1 ? path.length : separator;
    let entry = path.slice(start, end);
    if (entry.startsWith('"') || entry.startsWith("'")) {
      entry = entry.slice(1);
    }
    if (entry.endsWith('"') || entry.endsWith("'")) {
      entry = entry.slice(0, -1);
    }
    if (entry !== '') {
      entries.push(entry);
    }
    start = end + 1;
  }
  return entries;
}

/**
 * On Windows, keep one key of each case-insensitive group of `env`, the one Node keeps (the first
 * in sorting order), so that a runtime that passes every key (Bun) gives the child the same `PATH`
 * that {@link spawnProgram} searched. Other platforms get `env` unchanged.
 */
export function windowsChildEnv<T extends Record<string, string | undefined>>(
  env: T,
  platform: string = HOST_PLATFORM,
): T {
  if (platform !== 'win32') {
    return env;
  }
  const seen = new Set<string>();
  const result: Record<string, string | undefined> = {};
  for (const key of Object.keys(env).sort()) {
    const upper = key.toUpperCase();
    if (!seen.has(upper)) {
      seen.add(upper);
      result[key] = env[key];
    }
  }
  return result as T;
}

/** An error shaped like the one a spawn reports for a program it cannot find. */
function notFound(command: string, args: readonly string[]): Error {
  return Object.assign(new Error(`spawn ${command} ENOENT`), {
    code: 'ENOENT',
    errno: -4058,
    syscall: `spawn ${command}`,
    path: command,
    spawnargs: [...args],
  });
}

/**
 * The program to spawn for `command`.
 *
 * On Windows, a name without a directory or drive is resolved against `PATH` of the child
 * environment: each entry of {@link searchPathEntries} (a relative entry resolved against the
 * host process's current directory, as the runner anchors unquoted relative entries, rather than
 * against the child's working directory as libuv would), trying the name as given when it has an extension, then with
 * `.com` and `.exe`. The result is an absolute path. A name not found there throws an `ENOENT`
 * error instead of being looked up in the working directory. On other platforms, and for a name
 * with a directory or drive, `command` is returned unchanged.
 */
export function spawnProgram(
  command: string,
  args: readonly string[],
  env: Record<string, string | undefined>,
  platform: string = HOST_PLATFORM,
): string {
  if (platform !== 'win32' || /[\\/]/.test(command) || /^[A-Za-z]:/.test(command)) {
    return command;
  }
  const names = [
    ...(/\.[^.]+$/.test(command) ? [command] : []),
    `${command}.com`,
    `${command}.exe`,
  ];
  for (const entry of searchPathEntries(searchPathOf(env))) {
    const directory = win32.resolve(process.cwd(), entry);
    for (const name of names) {
      const candidate = win32.join(directory, name);
      if (isFile(candidate)) {
        return candidate;
      }
    }
  }
  throw notFound(command, args);
}
