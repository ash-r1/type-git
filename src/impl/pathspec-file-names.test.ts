/**
 * Names that type-git returns, read back through `pathspecFromFile`, against real Git. A name that
 * is not valid UTF-8 comes back C-quoted (`"caf\351.txt"`); Git unquotes a pathspec-file line that
 * starts with `"`, so such a name can be written as it is, to a file or to `stdin` with `'-'`.
 *
 * The round trips run on Linux only: APFS refuses such names, and Windows stores names as UTF-16.
 */

import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { DiffNameStatus, WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';

const IDENTITY: Record<string, string> = {
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};

const bytes = (...parts: (string | number[])[]): Buffer =>
  Buffer.concat(parts.map((part) => Buffer.from(part as string)));

// Latin-1 "café.txt", one with 0xff and a space, and one with a line feed and a quote among
// bytes that are not UTF-8: each comes back quoted.
const NAMES = [
  bytes('caf', [0xe9], '.txt'),
  bytes('x', [0xff], ' y.txt'),
  bytes('q"', [0xfe], '\\\n.txt'),
  // Valid UTF-8: comes back as it is.
  bytes('日本.txt'),
  bytes('new\nline.txt'),
];
const OTHER = 'other.txt';

/** A pathspec-file line for a returned name: a valid name with a line feed is quoted first. */
const line = (name: string): string => (/\n|\r$/.test(name) ? JSON.stringify(name) : name);

let git: GitContext;
let tempDir: string;
let count = 0;

beforeAll(async () => {
  git = { runtime: createNodeAdapters(), env: IDENTITY };
  tempDir = await mkdtemp(join(tmpdir(), 'type-git-pathspec-file-'));
});

afterAll(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

/** A repository with `names` and OTHER committed, then changed (and staged with `staged`). */
async function repository(
  staged: boolean,
  names: (Buffer | string)[] = NAMES,
): Promise<WorktreeRepo> {
  const repo = (await tg.init(git, join(tempDir, `r${++count}`))) as WorktreeRepo;
  const at = (file: Buffer | string) =>
    Buffer.concat([Buffer.from(`${repo.workdir}/`), Buffer.from(file)]);
  for (const file of [...names, OTHER]) {
    await writeFile(at(file), 'one\n');
  }
  await tg.add(repo, '.');
  await tg.commit(repo, { message: 'base' });
  for (const file of [...names, OTHER]) {
    await writeFile(at(file), 'two\n');
  }
  if (staged) {
    await tg.add(repo, '.');
  }
  return repo;
}

/** The names Git lists for `args`, as bytes in Latin-1 so that any byte compares. */
function listed(repo: WorktreeRepo, args: string[]): string[] {
  return execFileSync('git', ['-C', repo.workdir, ...args, '-z'])
    .toString('latin1')
    .split('\0')
    .filter((entry) => entry !== '')
    .sort();
}

const WANT = NAMES.map((name) => name.toString('latin1')).sort();

/** Every returned name but OTHER, one per line. */
async function pathList(repo: WorktreeRepo, staged: boolean): Promise<string> {
  const names = staged
    ? (
        (await tg.diff(repo, undefined, { staged: true, nameStatus: true })) as DiffNameStatus
      ).files.map((file) => file.path)
    : (await tg.status(repo)).entries.map((entry) => entry.path);
  const lines = names.filter((name) => name !== OTHER).map(line);
  expect(lines).toHaveLength(NAMES.length);
  return `${lines.join('\n')}\n`;
}

type Case = {
  staged: boolean;
  since?: [number, number];
  run: (repo: WorktreeRepo, from: { pathspecFromFile: string; stdin?: string }) => Promise<unknown>;
  /** The names the call acted on, read with plain Git. */
  acted: (repo: WorktreeRepo) => string[];
};

const CASES: Record<string, Case> = {
  add: {
    staged: false,
    run: (repo, from) => tg.add(repo, [], from),
    acted: (repo) => listed(repo, ['diff', '--cached', '--name-only']),
  },
  commit: {
    staged: true,
    run: (repo, from) => tg.commit(repo, { message: 'some', ...from }),
    acted: (repo) => listed(repo, ['show', '--name-only', '--format=']),
  },
  commitEx: {
    staged: true,
    run: (repo, from) => tg.commitEx(repo, { message: 'some', ...from }),
    acted: (repo) => listed(repo, ['show', '--name-only', '--format=']),
  },
  checkout: {
    staged: false,
    run: (repo, from) => tg.checkout(repo, [], from),
    acted: (repo) => {
      // The names no longer changed, OTHER included: restoring OTHER too is also a failure.
      const left = listed(repo, ['diff', '--name-only']);
      return [...WANT, OTHER].filter((name) => !left.includes(name));
    },
  },
  reset: {
    staged: true,
    run: (repo, from) => tg.reset(repo, undefined, from),
    acted: (repo) => listed(repo, ['diff', '--name-only']),
  },
  restore: {
    staged: false,
    run: (repo, from) => tg.restore(repo, [], from),
    acted: (repo) => {
      // The names no longer changed, OTHER included: restoring OTHER too is also a failure.
      const left = listed(repo, ['diff', '--name-only']);
      return [...WANT, OTHER].filter((name) => !left.includes(name));
    },
  },
  rm: {
    staged: true,
    since: [2, 26],
    run: (repo, from) => tg.rm(repo, [], { cached: true, force: true, ...from }),
    acted: (repo) => listed(repo, ['diff', '--cached', '--name-only', '--diff-filter=D']),
  },
  stashPush: {
    staged: false,
    since: [2, 26],
    run: (repo, from) => tg.stashPush(repo, from),
    acted: (repo) => listed(repo, ['stash', 'show', '--name-only']),
  },
};

describe.skipIf(process.platform !== 'linux')('returned names through pathspecFromFile', () => {
  for (const [name, entry] of Object.entries(CASES)) {
    const run = it.skipIf(entry.since !== undefined && !gitAtLeast(...entry.since));
    run(`${name}: from a file`, async () => {
      const repo = await repository(entry.staged);
      const file = join(tempDir, `list${count}.txt`);
      await writeFile(file, await pathList(repo, entry.staged));
      await entry.run(repo, { pathspecFromFile: file });
      expect(entry.acted(repo)).toEqual(WANT);
    });
    run(`${name}: from stdin`, async () => {
      const repo = await repository(entry.staged);
      await entry.run(repo, { pathspecFromFile: '-', stdin: await pathList(repo, entry.staged) });
      expect(entry.acted(repo)).toEqual(WANT);
    });
  }
});

describe.skipIf(process.platform !== 'linux')('the bytes of a name through pathspecFileNul', () => {
  it('reads a Uint8Array as it is', async () => {
    const repo = await repository(false);
    const input = Buffer.concat(NAMES.flatMap((name) => [name, Buffer.from([0])]));
    await tg.add(repo, [], { pathspecFromFile: '-', pathspecFileNul: true, stdin: input });
    expect(listed(repo, ['diff', '--cached', '--name-only'])).toEqual(WANT);
  });

  it('commitDryRun reads the list from stdin', async () => {
    const repo = await repository(true);
    const only = await tg.commitDryRun(repo, {
      only: true,
      pathspecFromFile: '-',
      stdin: `${JSON.stringify('new\nline.txt')}\n`,
    });
    expect(only.committable).toBe(true);
    expect(only.entries.filter((entry) => entry.index !== '.').map((entry) => entry.path)).toEqual([
      'new\nline.txt',
    ]);
  });
});

describe('stdin for pathspecFromFile', () => {
  it("is required with '-' and refused without it", async () => {
    const repo = await repository(true, ['a.txt', 'b.txt']);
    // With no input Git would read no pathspec: reset and stash push would act on every path.
    await expect(tg.reset(repo, undefined, { pathspecFromFile: '-' })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    await expect(tg.stashPush(repo, { pathspecFromFile: '-' })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    await expect(tg.add(repo, [], { pathspecFromFile: '-' })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    // Empty input reads as no pathspec too.
    for (const stdin of ['', new Uint8Array()]) {
      await expect(
        tg.reset(repo, undefined, { pathspecFromFile: '-', stdin }),
      ).rejects.toBeInstanceOf(GitArgumentError);
      await expect(tg.stashPush(repo, { pathspecFromFile: '-', stdin })).rejects.toBeInstanceOf(
        GitArgumentError,
      );
    }
    await expect(tg.checkout(repo, 'HEAD', { stdin: OTHER } as never)).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    const file = join(tempDir, 'other.txt');
    await writeFile(file, `${OTHER}\n`);
    await expect(
      tg.reset(repo, undefined, { pathspecFromFile: file, stdin: OTHER }),
    ).rejects.toBeInstanceOf(GitArgumentError);
    // @ts-expect-error -- stdin is read only with pathspecFromFile
    await expect(tg.add(repo, OTHER, { stdin: OTHER })).rejects.toBeInstanceOf(GitArgumentError);
    expect(listed(repo, ['diff', '--cached', '--name-only'])).toContain(OTHER);
    await tg.reset(repo, undefined, {
      pathspecFromFile: '-',
      stdin: new TextEncoder().encode(`${OTHER}\n`),
    });
    expect(listed(repo, ['diff', '--cached', '--name-only'])).not.toContain(OTHER);
    expect(listed(repo, ['diff', '--cached', '--name-only'])).toEqual(['a.txt', 'b.txt']);
  });
});

describe('stdin from another realm', () => {
  it('takes a Uint8Array made in another JavaScript context', async () => {
    // Only OTHER: the non-UTF-8 names cannot be written on every platform.
    const repo = await repository(false, []);
    const input = runInNewContext('new Uint8Array([111, 116, 104, 101, 114, 46, 116, 120, 116])');
    expect(input instanceof Uint8Array).toBe(false);
    await tg.add(repo, [], { pathspecFromFile: '-', stdin: input });
    expect(listed(repo, ['diff', '--cached', '--name-only'])).toEqual([OTHER]);
  });
});
