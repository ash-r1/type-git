/**
 * `log()` commit selection against real Git: following a renamed file, pickaxe, `diffFilter`,
 * message and committer patterns, the refs a walk starts from, and commit order. The option pairs
 * Git refuses or ignores are refused before Git runs.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { withoutRepositoryEnv } from '../../test/support/git-env.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { LogOpts, WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { diff } from './diff.js';
import { diffEx } from './extended/diff.js';
import { log } from './log.js';
import { show } from './show.js';

describe('log commit selection', () => {
  let root: string;
  let repo: WorktreeRepo;
  let spawn: { mockClear: () => void; mock: { calls: unknown[] } };

  const identity = {
    GIT_AUTHOR_NAME: 'Alice Author',
    GIT_AUTHOR_EMAIL: 'alice@example.com',
    GIT_COMMITTER_NAME: 'Carol Committer',
    GIT_COMMITTER_EMAIL: 'carol@example.com',
  };
  const env = (extra: Record<string, string> = {}): NodeJS.ProcessEnv => ({
    ...withoutRepositoryEnv(process.env),
    HOME: join(root, 'home'),
    XDG_CONFIG_HOME: join(root, 'home', '.config'),
    GIT_CONFIG_NOSYSTEM: '1',
    ...identity,
    ...extra,
  });
  const sh = (args: string[], extra?: Record<string, string>): string =>
    execFileSync('git', ['-C', repo.workdir, ...args], {
      encoding: 'utf8',
      env: env(extra),
    }).trim();
  /** Subjects as plain `git log` lists them for the same arguments. */
  const native = (...args: string[]): string[] => {
    const result = spawnSync('git', ['-C', repo.workdir, 'log', '--format=%s', ...args], {
      encoding: 'utf8',
      env: env(),
    });
    expect(result.status, result.stderr).toBe(0);
    return result.stdout.split('\n').filter((line) => line !== '');
  };
  const subjects = async (opts: LogOpts): Promise<string[]> =>
    (await log(repo, opts)).map((entry) => entry.subject);
  const commit = (message: string, date: string): void => {
    sh(['commit', '-q', '-m', message], {
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_DATE: date,
    });
  };
  const write = (path: string, content: string): void => {
    writeFileSync(join(repo.workdir, path), content);
  };

  /** type-git refuses the call before it starts any process. */
  async function refuses(call: () => Promise<unknown>, rule: string): Promise<void> {
    spawn.mockClear();
    await expect(call()).rejects.toThrow(GitArgumentError);
    await expect(call()).rejects.toThrow(rule);
    expect(spawn.mock.calls).toEqual([]);
  }

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-log-filters-'));
    const runtime = createNodeAdapters();
    const git: GitContext = {
      runtime,
      home: join(root, 'home'),
      env: { GIT_CONFIG_NOSYSTEM: '1', ...identity },
    };
    repo = (await initRepo(git, join(root, 'repo'), { initialBranch: 'main' })) as WorktreeRepo;
    write('a.txt', 'hello\n');
    sh(['add', 'a.txt']);
    commit('add a', '2020-01-01T00:00:00Z');
    sh(['branch', 'wip/old']);
    sh(['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    sh(['mv', 'a.txt', 'b.txt']);
    commit('rename to b', '2020-01-02T00:00:00Z');
    sh(['branch', 'feat/x']);
    write('b.txt', 'hello\nworld\n');
    write('c.txt', 'new\n');
    sh(['add', 'b.txt', 'c.txt']);
    commit('Fix world', '2020-01-03T00:00:00Z');
    sh(['tag', 'v1']);
    sh(['rm', '-q', 'b.txt']);
    commit('delete b', '2020-01-04T00:00:00Z');
    spawn = vi.spyOn(runtime.exec, 'spawn');
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('follows one file across a rename', async () => {
    expect(await subjects({ paths: ['b.txt'] })).toEqual(['delete b', 'Fix world', 'rename to b']);
    expect(await subjects({ paths: ['b.txt'], follow: true })).toEqual([
      'delete b',
      'Fix world',
      'rename to b',
      'add a',
    ]);
    expect(await subjects({ paths: ['b.txt'], follow: true })).toEqual(
      native('--follow', '--', 'b.txt'),
    );
  });

  it('refuses follow without exactly one path, as Git does', async () => {
    expect(spawnSync('git', ['-C', repo.workdir, 'log', '--follow'], { env: env() }).status).toBe(
      128,
    );
    // @ts-expect-error -- follow needs exactly one path
    await refuses(() => log(repo, { follow: true }), 'log.follow-paths');
    // @ts-expect-error -- follow needs exactly one path
    await refuses(() => log(repo, { follow: true, paths: ['a.txt', 'b.txt'] }), 'log.follow-paths');
  });

  it('selects commits by pickaxe', async () => {
    expect(await subjects({ pickaxe: 'world' })).toEqual(['delete b', 'Fix world']);
    expect(await subjects({ pickaxeGrep: 'wor' })).toEqual(['delete b', 'Fix world']);
    expect(await subjects({ pickaxe: 'w.rld', pickaxeRegex: true })).toEqual([
      'delete b',
      'Fix world',
    ]);
    expect(await subjects({ pickaxe: 'w.rld' })).toEqual([]);
  });

  it('keeps the whole change set with pickaxeAll before diffFilter', async () => {
    expect(await subjects({ pickaxe: 'world', diffFilter: 'A' })).toEqual([]);
    expect(await subjects({ pickaxe: 'world', diffFilter: 'A', pickaxeAll: true })).toEqual([
      'Fix world',
    ]);
    expect(await subjects({ pickaxe: 'world', diffFilter: 'A', pickaxeAll: true })).toEqual(
      native('-Sworld', '--diff-filter=A', '--pickaxe-all'),
    );
  });

  it('refuses the pickaxe pairs Git refuses', async () => {
    // @ts-expect-error -- Git refuses -S with -G
    await refuses(() => log(repo, { pickaxe: 'a', pickaxeGrep: 'b' }), 'log.pickaxe-pickaxeGrep');
    // An empty -S finds nothing on old Git and is refused by newer Git; only the run time sees ''.
    await refuses(() => log(repo, { pickaxe: '' }), 'log: pickaxe must not be empty');
    await refuses(() => log(repo, { pickaxeGrep: '' }), 'log: pickaxeGrep must not be empty');
  });

  it('passes pickaxeRegex with pickaxeGrep, which Git 2.33 and later refuse', async () => {
    const run = log(repo, { pickaxeGrep: 'wor', pickaxeRegex: true });
    if (gitAtLeast(2, 33)) {
      await expect(run).rejects.toThrow(/-G'? and '?--pickaxe-regex/);
    } else {
      expect((await run).map((c) => c.subject)).toEqual(['delete b', 'Fix world']);
    }
  });

  it('passes the pickaxe switches Git ignores alone to Git', async () => {
    expect(await subjects({ pickaxeRegex: true })).toEqual(native('--pickaxe-regex'));
    expect(await subjects({ pickaxeAll: true })).toEqual(native('--pickaxe-all'));
    expect(await subjects({ pickaxe: 'world', pickaxeAll: true })).toEqual([
      'delete b',
      'Fix world',
    ]);
  });

  it('selects commits by the kind of change', async () => {
    expect(await subjects({ diffFilter: 'D' })).toEqual(['delete b']);
    expect(await subjects({ diffFilter: 'R' })).toEqual(['rename to b']);
    expect(await subjects({ diffFilter: 'd' })).toEqual(native('--diff-filter=d'));
    expect(await subjects({ diffFilter: '' })).toHaveLength(4);
    await refuses(() => log(repo, { diffFilter: 'Z' }), 'log.diffFilter');
  });

  it('matches message and committer patterns', async () => {
    expect(await subjects({ grep: ['delete', 'rename'] })).toEqual(['delete b', 'rename to b']);
    expect(await subjects({ grep: ['to', 'rename'], allMatch: true })).toEqual(['rename to b']);
    expect(await subjects({ grep: 'b$', invertGrep: true })).toEqual(['Fix world', 'add a']);
    expect(await subjects({ grep: 'fix' })).toEqual([]);
    expect(await subjects({ grep: 'fix', ignoreCase: true })).toEqual(['Fix world']);
    expect(await subjects({ committer: 'Carol' })).toHaveLength(4);
    expect(await subjects({ committer: 'Alice' })).toEqual([]);
    expect(await subjects({ author: 'alice', ignoreCase: true })).toHaveLength(4);
    // --regexp-ignore-case also reaches -S and -G.
    expect(await subjects({ pickaxe: 'WORLD' })).toEqual([]);
    expect(await subjects({ pickaxe: 'WORLD', ignoreCase: true })).toEqual(native('-SWORLD', '-i'));
    expect(await subjects({ pickaxeGrep: 'WOR', ignoreCase: true })).toEqual([
      'delete b',
      'Fix world',
    ]);
    // An empty pattern reaches Git, where it matches every message.
    expect(await subjects({ grep: '' })).toHaveLength(4);
  });

  it('passes the pattern switches Git ignores without a pattern to Git', async () => {
    expect(await subjects({ ignoreCase: true })).toEqual(native('--regexp-ignore-case'));
    expect(await subjects({ allMatch: true, author: 'Alice' })).toEqual(
      native('--all-match', '--author=Alice'),
    );
    expect(await subjects({ invertGrep: true })).toEqual(native('--invert-grep'));
    // Git 2.31 and older invert author instead; later Git ignores invertGrep without grep.
    const inverted = await subjects({ invertGrep: true, author: 'Alice' });
    expect(inverted).toEqual(native('--invert-grep', '--author=Alice'));
    expect(inverted).toHaveLength(gitAtLeast(2, 32) ? 4 : 0);
  });

  it('starts from the selected refs', async () => {
    expect(await subjects({ ref: 'refs/heads/wip/old', branches: 'feat/*' })).toEqual([
      'rename to b',
      'add a',
    ]);
    expect(await subjects({ branches: 'feat/*' })).toEqual(native('--branches=feat/*'));
    expect(await subjects({ tags: true })).toEqual(['Fix world', 'rename to b', 'add a']);
    expect(await subjects({ tags: 'nomatch*' })).toEqual([]);
    expect(await subjects({ remotes: true })).toEqual(['add a']);
    expect(await subjects({ glob: ['heads/feat/*', 'refs/remotes/*'] })).toEqual([
      'rename to b',
      'add a',
    ]);
    // For branches Git reads the pattern without refs/heads/.
    expect(await subjects({ exclude: 'main', branches: true })).toEqual(['rename to b', 'add a']);
    expect(await subjects({ exclude: 'main', branches: true })).toEqual(
      native('--exclude=main', '--branches'),
    );
    // Short-name selectors share one pattern form, as do all and glob.
    expect(await subjects({ exclude: 'main', branches: true, tags: 'nomatch*' })).toEqual([
      'rename to b',
      'add a',
    ]);
    // A pattern that starts with - stays the value of -S.
    expect(await subjects({ pickaxe: '-x' })).toEqual(native('-S-x'));
    // Git clears --exclude after the next selector; type-git repeats it before each glob.
    expect(
      await subjects({
        exclude: 'refs/heads/main',
        glob: ['refs/heads/m*', 'refs/heads/*'],
      }),
    ).toEqual(['rename to b', 'add a']);
  });

  it('passes exclude to Git whatever the selectors', async () => {
    expect(await subjects({ exclude: 'refs/heads/main' })).toEqual(
      native('--exclude=refs/heads/main'),
    );
    // With selectors of both pattern forms, the short name matches only for branches.
    expect(await subjects({ exclude: 'main', branches: true, all: true })).toEqual(
      native('--exclude=main', '--all', '--exclude=main', '--branches'),
    );
  });

  it('orders commits', async () => {
    for (const order of ['topo', 'date', 'author-date'] as const) {
      expect(await subjects({ order })).toEqual(native(`--${order}-order`));
    }
    // @ts-expect-error -- not an order
    await refuses(() => log(repo, { order: 'random' }), 'log.order');
  });
  it('filters diff and show by the kind of change', async () => {
    // From the first commit to HEAD, a.txt is deleted (its rename to b.txt and b.txt's deletion)
    // and c.txt is added.
    expect(await diff(repo, 'HEAD~3..HEAD', { nameOnly: true, diffFilter: 'A' })).toEqual([
      'c.txt',
    ]);
    expect(await diff(repo, 'HEAD~3..HEAD', { nameOnly: true, diffFilter: 'a' })).toEqual([
      'a.txt',
    ]);
    expect(await show(repo, 'HEAD~1', { nameOnly: true, format: '', diffFilter: 'M' })).toBe(
      'b.txt\n',
    );
    expect(await show(repo, 'HEAD~1', { nameOnly: true, format: '', diffFilter: 'A' })).toBe(
      'c.txt\n',
    );
    await refuses(() => diff(repo, 'HEAD~1..HEAD', { diffFilter: 'S' }), 'diff.diffFilter');
    await refuses(() => show(repo, 'HEAD', { diffFilter: 'q' }), 'show.diffFilter');
    // With no matching file Git drops the commit header too.
    expect(await show(repo, 'HEAD~1', { format: '%s', diffFilter: 'D' })).toBe('');
    const ex = await diffEx(repo, 'HEAD~3..HEAD', { diffFilter: 'A' });
    expect(ex.files.map((file) => [file.path, file.status, file.additions])).toEqual([
      ['c.txt', 'A', 1],
    ]);
  });
});
