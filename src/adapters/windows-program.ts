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

/** Whether `path` names an existing regular file. */
function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/**
 * The `PATH` value the child searches: the variant Node passes on (the first key in sorting
 * order among the case variants), or the parent's `PATH` when the child environment has none, as
 * libuv falls back to it.
 */
function searchPathOf(env: Record<string, string | undefined>): string {
  const key = Object.keys(env)
    .filter((name) => name.toUpperCase() === 'PATH' && env[name] !== undefined)
    .sort()[0];
  if (key !== undefined) {
    return env[key] as string;
  }
  const parentKey = Object.keys(process.env)
    .filter((name) => name.toUpperCase() === 'PATH' && process.env[name] !== undefined)
    .sort()[0];
  return parentKey === undefined ? '' : (process.env[parentKey] as string);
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
 * environment: each nonempty entry (quotes removed, a relative entry resolved against the child's
 * working directory, as libuv does), trying the name as given when it has an extension, then with
 * `.com` and `.exe`. The result is an absolute path. A name not found there throws an `ENOENT`
 * error instead of being looked up in the working directory. On other platforms, and for a name
 * with a directory or drive, `command` is returned unchanged.
 */
export function spawnProgram(
  command: string,
  args: readonly string[],
  env: Record<string, string | undefined>,
  cwd: string | undefined,
  platform: string = process.platform,
): string {
  if (platform !== 'win32' || /[\\/]/.test(command) || /^[A-Za-z]:/.test(command)) {
    return command;
  }
  const names = [
    ...(/\.[^.]+$/.test(command) ? [command] : []),
    `${command}.com`,
    `${command}.exe`,
  ];
  const base = win32.resolve(process.cwd(), cwd ?? '.');
  for (const raw of searchPathOf(env).split(';')) {
    const entry =
      raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
    if (entry === '') {
      continue;
    }
    const directory = win32.resolve(base, entry);
    for (const name of names) {
      const candidate = win32.join(directory, name);
      if (isFile(candidate)) {
        return candidate;
      }
    }
  }
  throw notFound(command, args);
}
