/**
 * Every command function treats an option given as `undefined` as an option not given.
 *
 * The option types accept an explicit `undefined` (for `exactOptionalPropertyTypes`), so the run
 * time must not tell `{ key: undefined }` from `{}`. Each function of the main, `lfs`,
 * `plumbing` and `legacy` entries is first called with an options proxy that records the keys
 * the function reads. It is then called with those keys set to `undefined` and with `{}`, on a
 * recording runtime, and the two must spawn the same commands (argv, environment, stdin) and end
 * the same way. The keys come from the implementation, so a new option is covered without a list.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import type { RuntimeAdapters, SpawnOptions } from '../core/adapters.js';
import type { GitContext } from '../core/context.js';
import { createBareRepo, createWorktreeRepo } from '../internal/repo-state.js';
import { CliRunner } from '../runner/cli-runner.js';

type Spawned = { argv: string[]; env?: unknown; stdin?: unknown };
type Outcome = { spawned: Spawned[]; result?: string; error?: string };
type Target = 'worktree' | 'bare' | 'context' | 'worktree-lfs';

function recording(spawned: Spawned[]): RuntimeAdapters {
  const result = { stdout: '', stderr: '', exitCode: 0, aborted: false };
  return {
    exec: {
      getCapabilities: () => ({
        canSpawnProcess: true,
        canReadEnv: true,
        canWriteTemp: true,
        supportsAbortSignal: true,
        supportsKillSignal: true,
        runtime: 'node' as const,
      }),
      spawn: async (options: SpawnOptions) => {
        const stdin = options.stdin;
        spawned.push({
          argv: [...options.argv],
          env: options.env,
          stdin: typeof stdin === 'string' || stdin instanceof Uint8Array ? stdin : typeof stdin,
        });
        return result;
      },
    },
    fs: {
      createTempFile: async () => '/tmp/type-git-sweep/temp',
      tail: async () => undefined,
      deleteFile: async () => undefined,
      deleteDirectory: async () => undefined,
      exists: async () => true,
      writeFile: async () => undefined,
    },
  } as RuntimeAdapters;
}

function describeValue(value: unknown): string {
  if (value instanceof Error) {
    return `${value.name}: ${value.message}`;
  }
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

/** Positional arguments to try before the options: a word, a config key, a path, an index, a list. */
const FILLERS: readonly unknown[] = ['x', 'a.b', '/a', 0, ['x']];
const TARGETS = ['worktree', 'bare', 'context'] as const;
const POSITIONS = [1, 2, 3, 4] as const;

/** Keys every object answers, which are not options. */
const NOT_OPTIONS = new Set([
  'then',
  'toJSON',
  'constructor',
  ...Object.getOwnPropertyNames(Object.prototype),
]);

async function call(
  fn: (...args: unknown[]) => unknown,
  target: Target,
  position: number,
  options: object,
  filler: unknown = 'x',
): Promise<Outcome> {
  const spawned: Spawned[] = [];
  const runtime = recording(spawned);
  const runner = new CliRunner(runtime);
  const handle =
    target === 'worktree'
      ? createWorktreeRepo(runner, '/repo')
      : target === 'worktree-lfs'
        ? createWorktreeRepo(runner, '/repo', { skipSmudge: true }, true)
        : target === 'bare'
          ? createBareRepo(runner, '/repo.git')
          : ({ runtime } satisfies GitContext);
  const args: unknown[] = [handle, ...Array.from({ length: position - 1 }, () => filler), options];
  try {
    const value = await Promise.race([
      Promise.resolve(fn(...args)),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), 2000)),
    ]);
    return { spawned, result: describeValue(value) };
  } catch (error) {
    return { spawned, error: describeValue(error) };
  }
}

/** The option keys `fn` reads when its options sit at `position`. */
async function keysRead(
  fn: (...args: unknown[]) => unknown,
  target: Target,
  position: number,
  filler: unknown,
): Promise<string[]> {
  const keys = new Set<string>();
  const note = (key: string | symbol) => {
    if (typeof key === 'string' && !NOT_OPTIONS.has(key)) {
      keys.add(key);
    }
  };
  const probe = new Proxy(
    {},
    {
      get: (_object, key) => {
        note(key);
        return undefined;
      },
      has: (_object, key) => {
        note(key);
        return false;
      },
      getOwnPropertyDescriptor: (_object, key) => {
        note(key);
        return undefined;
      },
    },
  );
  await call(fn, target, position, probe, filler);
  return [...keys].sort();
}

const functions = Object.entries(tg)
  .filter(
    (entry): entry is [string, (...args: unknown[]) => unknown] => typeof entry[1] === 'function',
  )
  .sort(([a], [b]) => a.localeCompare(b));

describe('an option given as undefined is an option not given, in every function', () => {
  it.each(functions)('%s', async (_name, fn) => {
    for (const target of TARGETS) {
      for (const position of POSITIONS) {
        for (const filler of FILLERS) {
          const keys = await keysRead(fn, target, position, filler);
          if (keys.length === 0) {
            continue;
          }
          const explicit = Object.fromEntries(keys.map((key) => [key, undefined]));
          const given = await call(fn, target, position, explicit, filler);
          const left = await call(fn, target, position, {}, filler);
          expect({ target, position, keys, ...given }).toEqual({ target, position, keys, ...left });
        }
      }
    }
  });

  it('reaches the options of most functions', async () => {
    const unread: string[] = [];
    for (const [name, fn] of functions) {
      let read = false;
      for (const target of TARGETS) {
        for (const position of POSITIONS) {
          for (const filler of FILLERS) {
            if ((await keysRead(fn, target, position, filler)).length > 0) {
              read = true;
            }
          }
        }
      }
      if (!read) {
        unread.push(name);
      }
    }
    // Only the helpers that take no options (parsers, guards, error classes) are left.
    expect(unread.length).toBeLessThan(functions.length / 4);
  });
});

/**
 * Every function that takes `ExecOpts` passes the call's `env` to each Git process it starts,
 * and keeps the variables it sets itself. A function reads `env` when it takes `ExecOpts`; the
 * call with `env` must spawn the same commands as the call without it, each with the call's
 * variable, and the variables type-git fixes for its own output must keep their values.
 */
describe("every function passes the call's env to each Git process", () => {
  const MARK = 'TYPE_GIT_SWEEP_ENV';
  /** Variables type-git sets itself; the call's `env` names them all, and must not win. */
  const FIXED = [
    'GIT_TEXTDOMAINDIR',
    'GIT_LITERAL_PATHSPECS',
    'GIT_LFS_SKIP_SMUDGE',
    'GIT_LFS_FORCE_PROGRESS',
  ];
  const callEnv = {
    [MARK]: '1',
    ...Object.fromEntries(FIXED.map((name) => [name, 'from-call'])),
  };
  const envOf = (spawned: Spawned): Record<string, string> =>
    (spawned.env ?? {}) as Record<string, string>;

  /**
   * Functions whose `env` is not this one: the open functions' `env` configures the handle, and
   * `raw()` and `command()` apply theirs over type-git's own settings.
   */
  const OTHER_ENV = new Set(['openRepo', 'openBareRepo', 'openAnyRepo', 'raw', 'command']);

  /**
   * Options to try besides `{}`: each key the function reads set to `true` (which reaches the
   * forms behind a flag, such as `merge({ abort: true })` or `revParse({ gitDir: true })`), and
   * an LFS progress callback, under which type-git sets `GIT_LFS_FORCE_PROGRESS`.
   */
  const variants = (keys: string[]): Record<string, unknown>[] => [
    {},
    { onLfsProgress: () => undefined },
    ...keys
      .filter((key) => key !== 'env' && key !== 'signal' && !key.startsWith('on'))
      .map((key) => ({ [key]: true })),
  ];

  /** The commands compared per function, and the fixed variables seen set, for the check below. */
  const compared = new Map<string, number>();
  const fixedSeen = new Set<string>();

  it.each(functions.filter(([name]) => !OTHER_ENV.has(name)))('%s', async (fnName, fn) => {
    const problems: unknown[] = [];
    let checked = 0;
    for (const target of [...TARGETS, 'worktree-lfs'] as const) {
      for (const position of POSITIONS) {
        for (const filler of FILLERS) {
          const keys = await keysRead(fn, target, position, filler);
          // `length` is read from a list argument (such as paths), not from options.
          if (keys.length === 0 || keys.includes('length')) {
            continue;
          }
          for (const options of variants(keys)) {
            const left = await call(fn, target, position, options, filler);
            if (left.spawned.length === 0) {
              continue;
            }
            const given = await call(fn, target, position, { ...options, env: callEnv }, filler);
            const where = { target, position, filler, options: Object.keys(options) };
            const argv = (o: Outcome) => o.spawned.map((spawned) => spawned.argv);
            if (JSON.stringify(argv(given)) !== JSON.stringify(argv(left))) {
              problems.push({ ...where, problem: 'other commands', given: argv(given) });
              continue;
            }
            checked += given.spawned.length;
            given.spawned.forEach((spawned, index) => {
              const env = envOf(spawned);
              const before = envOf(left.spawned[index]!);
              for (const fixed of FIXED) {
                if (before[fixed] !== undefined) {
                  fixedSeen.add(fixed);
                }
              }
              if (env[MARK] !== '1') {
                problems.push({ ...where, problem: 'env not passed', argv: spawned.argv });
              }
              for (const name of FIXED) {
                if (before[name] !== undefined && env[name] !== before[name]) {
                  problems.push({ ...where, problem: `${name} overridden`, argv: spawned.argv });
                }
              }
            });
          }
        }
      }
    }
    compared.set(fnName, checked);
    expect(problems).toEqual([]);
  });

  it('compares the commands of the functions that run Git, with each fixed variable set', () => {
    // The control and query forms reached only through a flag.
    for (const name of ['merge', 'mergeEx', 'revParse', 'commitEx', 'lfsPull', 'checkout']) {
      expect(compared.get(name), name).toBeGreaterThan(0);
    }
    const reached = [...compared.values()].filter((count) => count > 0).length;
    expect(reached).toBeGreaterThan(compared.size / 2);
    expect([...fixedSeen].sort()).toEqual([...FIXED].sort());
  });
});

describe('the exactOptionalPropertyTypes type test lists every option type', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
  /** Option types that are not light API options, or not exported from a public entry. */
  const NOT_LISTED = new Set([
    // Built by type-git for an adapter, which may tell a key left out from one set to undefined.
    'SpawnOptions',
    'TailOptions',
    // Generic helper, and runner types of the strict entry.
    'CheckedOptions',
    'RunOptions',
    'CommandRunOptions',
  ]);

  function sources(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        return ['internal', 'commands', 'strict', 'constraints'].includes(entry.name)
          ? []
          : sources(path);
      }
      return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
    });
  }

  it('names each exported *Opts and *Options type', () => {
    const declared = new Set<string>();
    for (const file of sources(join(root, 'src'))) {
      for (const match of readFileSync(file, 'utf8').matchAll(
        /^export (?:type|interface) ([A-Z]\w*(?:Opts|Options))\b/gm,
      )) {
        declared.add(match[1]!);
      }
    }
    const test = readFileSync(
      join(root, 'test/npm-integration/typescript/explicit-undefined.ts'),
      'utf8',
    );
    const listed = new Set([...test.matchAll(/NoneRefuse<(\w+)>/g)].map((match) => match[1]!));
    const missing = [...declared].filter((name) => !(listed.has(name) || NOT_LISTED.has(name)));
    expect(missing).toEqual([]);
    expect(declared.size).toBeGreaterThan(100);
  });
});
