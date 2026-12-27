/**
 * Git translates its messages when the locale names a language it has a catalog for, and the
 * error categories read Git's English messages. By default type-git keeps Git's messages
 * untranslated; `localizedMessages: true` lets Git translate them.
 *
 * The test needs no installed translation: it compiles a locale into a temporary `LOCPATH`
 * (glibc does not translate under `C` or `C.UTF-8`) and writes a catalog with one translated
 * message into a temporary `GIT_TEXTDOMAINDIR`, so it runs on Linux only. When `localedef` (or
 * the locale sources it reads) is missing the suite is skipped, unless
 * `TYPE_GIT_REQUIRE_LOCALEDEF=true` (set in CI), in which case it fails so that a skipped run
 * cannot be mistaken for a passing one.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import { GitError } from '../core/types.js';

const REQUIRE_LOCALEDEF = process.env.TYPE_GIT_REQUIRE_LOCALEDEF === 'true';

/**
 * Compiles `en_US.UTF-8` into a new temporary directory for `LOCPATH`, or returns `undefined`
 * when this is not Linux or `localedef` cannot build it. Any real locale works, as the catalog
 * the tests use is their own.
 */
function compileLocale(): string | undefined {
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

const LOCALES = compileLocale();

if (REQUIRE_LOCALEDEF && process.platform === 'linux' && LOCALES === undefined) {
  throw new Error(
    'TYPE_GIT_REQUIRE_LOCALEDEF=true but `localedef -i en_US -f UTF-8` failed: install locales',
  );
}

/** 2.53.0-rc0 and -rc1 (and builds on top of them) predate the "gettext: enabled" line. */
const UNREPORTED_RC = /^git version 2\.53\.0[.-]rc[01]\b/;

/**
 * False only when the selected Git says it was built without gettext (NO_GETTEXT): since Git
 * 2.53.0-rc2 `git version --build-options` prints "gettext: enabled" for a build that can
 * translate, and such a build ignores every catalog. Older releases (2.53.0-rc0 and -rc1
 * included) do not report it, so the tests still run.
 */
const GETTEXT = (() => {
  // Without a compiled locale (any OS but Linux, or no localedef) the suite skips anyway.
  if (LOCALES === undefined || !gitAtLeast(2, 53)) {
    return true;
  }
  const result = spawnSync('git', ['version', '--build-options'], {
    encoding: 'utf8',
    timeout: 10000,
  });
  if (result.status !== 0) {
    // The failing expect stops the module before the suite's afterAll is registered.
    rmSync(LOCALES, { recursive: true, force: true });
  }
  expect(result.status, result.stderr).toBe(0);
  const lines = result.stdout.split('\n');
  if (lines.includes('gettext: enabled')) {
    return true;
  }
  return UNREPORTED_RC.test(lines[0] ?? '');
})();

// A Git that cannot translate turns the untranslated cases into no-ops too, so the whole suite
// skips, and CI (which requires the suite) fails instead of passing without the control.
if (!GETTEXT && LOCALES !== undefined) {
  // The suite's afterAll never runs, so remove the compiled locale here.
  rmSync(LOCALES, { recursive: true, force: true });
  if (REQUIRE_LOCALEDEF) {
    throw new Error(
      'TYPE_GIT_REQUIRE_LOCALEDEF=true but the selected Git was built without gettext',
    );
  }
  console.warn('Skipping localizedMessages tests: selected Git was built without gettext.');
}

/** The message remote-curl.c prints for a failed HTTP request, and its "translation". */
const MSGID = "unable to access '%s': %s";
const MSGSTR = "TRANSLATED-ACCESS '%s': %s";

/** The lines builtin/clean.c prints for each path, and their "translations". */
const CLEAN_MESSAGES = {
  'Removing %s\n': 'TRANSLATED-REMOVING %s\n',
  'Would remove %s\n': 'TRANSLATED-WOULD %s\n',
  // ref-filter.c, for %(upstream:track) in `git branch`.
  gone: 'TRANSLATED-GONE',
};

/** builtin/push.c's report of a failed push, which follows the ` ! [rejected]` lines. */
const PUSH_MESSAGES = {
  "failed to push some refs to '%s'": "TRANSLATED-PUSH '%s'",
};

/** A GNU gettext `.mo` file holding `messages` (no hash table, ids sorted). */
function compileCatalog(messages: Record<string, string>): Buffer {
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

/** `env` without the isolated `GIT_DIR`, for commands in a repository of their own. */
function cleanEnvOf(env: Record<string, string>): Record<string, string> {
  const { GIT_DIR: _gitDir, ...rest } = env;
  return rest;
}

function closedPort(): Promise<number> {
  return new Promise((resolve) => {
    const server: Server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

describe.runIf(LOCALES !== undefined && GETTEXT)('localizedMessages against real Git', () => {
  let tempDir: string;
  let env: Record<string, string>;
  let url: string;

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-localized-'));
    const catalogDir = join(tempDir, 'textdomain', 'en', 'LC_MESSAGES');
    await mkdir(catalogDir, { recursive: true });
    await writeFile(
      join(catalogDir, 'git.mo'),
      compileCatalog({ [MSGID]: MSGSTR, ...CLEAN_MESSAGES, ...PUSH_MESSAGES }),
    );
    // `lsRemote` runs in the test's working directory; an empty repository of our own keeps the
    // checkout's `.git/config` (an `insteadOf` rewriting the URL, say) out of the commands. An empty
    // `--template=` keeps a template directory's `config` from being copied into it.
    const isolated = join(tempDir, 'isolated.git');
    execFileSync('git', ['init', '-q', '--bare', '--template=', isolated]);
    env = {
      GIT_DIR: isolated,
      LOCPATH: LOCALES as string,
      LC_ALL: 'en_US.UTF-8',
      // glibc prefers LANGUAGE to LC_ALL, so a developer's own setting must not pick a language.
      LANGUAGE: 'en',
      GIT_TEXTDOMAINDIR: join(tempDir, 'textdomain'),
      GIT_TERMINAL_PROMPT: '0',
      GIT_CONFIG_NOSYSTEM: '1',
    };
    url = `http://127.0.0.1:${await closedPort()}/repo.git`;
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
    if (LOCALES !== undefined) {
      await rm(LOCALES, { recursive: true, force: true });
    }
  });

  async function lsRemoteError(localizedMessages: boolean | undefined): Promise<GitError> {
    const git: GitContext = {
      runtime: createNodeAdapters(),
      home: tempDir,
      inheritEnv: {
        remove: [
          'HTTP_PROXY',
          'HTTPS_PROXY',
          'http_proxy',
          'https_proxy',
          'ALL_PROXY',
          'all_proxy',
        ],
      },
      env,
      ...(localizedMessages === undefined ? {} : { localizedMessages }),
    };
    const error = await tg.lsRemote(git, url).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GitError);
    return error as GitError;
  }

  it('lets Git translate its messages with localizedMessages: true', async () => {
    // The control: the locale and the catalog do translate the message.
    const error = await lsRemoteError(true);
    expect(error.context.stderr).toContain('TRANSLATED-ACCESS');
    expect(error.category).toBe('unknown');
  });

  it.each([
    ['by default', undefined],
    ['with localizedMessages: false', false],
  ])('keeps Git messages untranslated %s, so the category is read', async (_name, value) => {
    const error = await lsRemoteError(value);
    expect(error.context.stderr).toContain('unable to access');
    expect(error.context.stderr).not.toContain('TRANSLATED-ACCESS');
    expect(error.category).toBe('network');
    expect(error.isRetryable()).toBe(true);
  });

  it('reads the paths clean reports with localizedMessages: true', async () => {
    const work = join(tempDir, 'clean-work');
    execFileSync('git', ['init', '-q', '--template=', work]);
    await writeFile(join(work, 'a.txt'), 'a');
    await writeFile(join(work, 'b.txt'), 'b');
    const cleanEnv = cleanEnvOf(env);
    // The control: the catalog translates the lines clean prints.
    const translated = execFileSync('git', ['-C', work, 'clean', '-n'], {
      env: { ...process.env, ...cleanEnv },
      encoding: 'utf8',
    });
    expect(translated).toContain('TRANSLATED-WOULD a.txt');
    const git: GitContext = {
      runtime: createNodeAdapters(),
      home: tempDir,
      env: cleanEnv,
      localizedMessages: true,
    };
    const repo = await tg.openRepo(git, work);
    expect((await tg.clean(repo, { dryRun: true })).sort()).toEqual(['a.txt', 'b.txt']);
    expect((await tg.clean(repo, { force: true })).sort()).toEqual(['a.txt', 'b.txt']);
  });

  it('reads a gone upstream in branchList with localizedMessages: true', async () => {
    const work = join(tempDir, 'branch-work');
    execFileSync('git', ['init', '-q', '--template=', work]);
    const run = (args: string[]): string =>
      execFileSync('git', ['-C', work, ...args], {
        env: { ...process.env, ...cleanEnvOf(env) },
        encoding: 'utf8',
      });
    // `init -b` needs Git 2.28.
    run(['symbolic-ref', 'HEAD', 'refs/heads/main']);
    run([
      '-c',
      'user.name=F',
      '-c',
      'user.email=f@example.com',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'x',
    ]);
    // An upstream whose remote-tracking ref does not exist is gone.
    run(['config', 'branch.main.remote', 'origin']);
    run(['config', 'branch.main.merge', 'refs/heads/main']);
    run(['config', 'remote.origin.url', 'https://example.com/repo.git']);
    run(['config', 'remote.origin.fetch', '+refs/heads/*:refs/remotes/origin/*']);
    // The control: the catalog translates the track atom.
    expect(run(['branch', '--format=%(upstream:track,nobracket)'])).toContain('TRANSLATED-GONE');
    const git: GitContext = {
      runtime: createNodeAdapters(),
      home: tempDir,
      env: cleanEnvOf(env),
      localizedMessages: true,
    };
    const repo = await tg.openRepo(git, work);
    const [main] = await tg.branchList(repo);
    expect(main?.gone).toBe(true);
  });

  it('reads the refs a push rejects with localizedMessages: true', async () => {
    // transport.c prints the ` ! [rejected]` lines without gettext, so they stay English.
    const remote = join(tempDir, 'push-remote.git');
    const work = join(tempDir, 'push-work');
    execFileSync('git', ['init', '-q', '--bare', '--template=', remote]);
    execFileSync('git', ['init', '-q', '--template=', work]);
    const run = (args: string[]): string =>
      execFileSync('git', ['-C', work, '-c', 'user.name=F', '-c', 'user.email=f@e.com', ...args], {
        // HOME: a developer's own push settings stay out.
        env: { ...process.env, ...cleanEnvOf(env), HOME: tempDir },
        encoding: 'utf8',
      });
    run(['symbolic-ref', 'HEAD', 'refs/heads/main']);
    run(['commit', '-q', '--allow-empty', '-m', 'a']);
    run(['push', '-q', remote, 'main']);
    run(['commit', '-q', '--amend', '--allow-empty', '-m', 'b']);
    const git: GitContext = {
      runtime: createNodeAdapters(),
      home: tempDir,
      env: cleanEnvOf(env),
      localizedMessages: true,
    };
    const repo = await tg.openRepo(git, work);
    const error = await tg.push(repo, { remote, refspec: 'main' }).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GitError);
    // The control: the catalog translates push's own report.
    expect((error as GitError).context.stderr).toContain('TRANSLATED-PUSH');
    expect((error as GitError).pushRejections()).toEqual([
      { ref: 'main', source: 'main', reason: 'non-fast-forward', remote: false },
    ]);
  });
});
