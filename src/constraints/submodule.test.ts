import { describe, expect, it } from 'vitest';
import {
  gitUrlBasename,
  normalizeSubmodulePath,
  validSubmoduleAddDefaultPath,
  validSubmoduleAddGuessablePath,
  validSubmoduleAddGuessedName,
  validSubmoduleAddGuessedPath,
  validSubmoduleAddGuessedUnforcedName,
  validSubmoduleAddPath,
  validSubmoduleAddPathName,
  validSubmoduleAddRepository,
  validSubmoduleAddUnforcedPath,
  validSubmoduleAddUnforcedPathName,
  validSubmoduleName,
} from './submodule.js';

describe('git_url_basename (dir.c, Git 2.55.0)', () => {
  it.each([
    ['../up', 'up'],
    ['../up.git', 'up'],
    ['../up/.git', 'up'],
    ['../up/.git//', 'up'],
    ['https://user@host.example/a/b.git', 'b'],
    ['ssh://u@host:2222', 'host'],
    ['host:2222', 'host'],
    ['/foo/bar:2222.git', '2222'],
    ['foo:bar.git', 'bar'],
    ['../a\tb  c ', 'a b c'],
    ['../-x', '-x'],
    // Only space, tab, newline and carriage return are spaces; \f is kept (as a space).
    ['../x.git\f', 'x.git'],
    ['../.git', '..'],
    ['host:', 'host'],
  ])('guesses %j as %j', (repo, name) => {
    expect(gitUrlBasename(repo, false)).toBe(name);
  });

  it.each(['/', '//', ':', '.git', 'https://u@/'])('cannot guess %j', (repo) => {
    expect(gitUrlBasename(repo, false)).toBeUndefined();
  });

  it('reads "\\" as a directory separator only on Windows', () => {
    expect(gitUrlBasename('c:foo\\-x', false)).toBe('foo\\-x');
    expect(gitUrlBasename('c:foo\\-x', true)).toBe('-x');
  });
});

describe('submodule add words', () => {
  it('accepts relative URLs, absolute paths and words with a colon as repositories', () => {
    for (const repo of ['./up', '../up', '.\\up', '/srv/up', '\\up', 'host:up', 'https://h/up']) {
      expect(validSubmoduleAddRepository(repo), repo).toBe(true);
    }
    for (const repo of ['', 'up', '.up', '..up', '-x']) {
      expect(validSubmoduleAddRepository(repo), repo).toBe(false);
    }
  });

  it('refuses a guessed path only when every platform reading refuses it', () => {
    expect(validSubmoduleAddGuessablePath('/')).toBe(false);
    expect(validSubmoduleAddGuessablePath('../..')).toBe(true);
    expect(validSubmoduleAddGuessedPath('../..')).toBe(false);
    expect(validSubmoduleAddGuessedPath('../.')).toBe(false);
    expect(validSubmoduleAddGuessedPath('../up')).toBe(true);
    expect(validSubmoduleAddGuessedName('host:a\\..')).toBe(false);
    expect(validSubmoduleAddGuessedName('../up')).toBe(true);
    expect(validSubmoduleAddGuessablePath('../up')).toBe(true);
    expect(validSubmoduleAddDefaultPath('../-x')).toBe(false);
    expect(validSubmoduleAddDefaultPath('c:foo\\-x')).toBe(true);
    expect(validSubmoduleAddDefaultPath('../up')).toBe(true);
  });

  it('checks the guessed path and name under one platform reading', () => {
    // "/" guesses a\..\. (a path, not a name); "\\" guesses "." (a name, not a path).
    expect(validSubmoduleAddGuessedPath('./a\\..\\.')).toBe(true);
    expect(validSubmoduleAddGuessedName('./a\\..\\.')).toBe(false);
    expect(validSubmoduleAddGuessedName('./up')).toBe(true);
    // A dash guess under one reading and a dot guess under the other is still refused unforced.
    expect(validSubmoduleAddDefaultPath('./-a\\..')).toBe(false);
    expect(validSubmoduleAddDefaultPath('./-x')).toBe(false);
    // "/" guesses a\\..\\-x (no dash, not a name); "\\" guesses -x (a name with a dash).
    expect(validSubmoduleAddGuessedName('./a\\..\\-x')).toBe(true);
    expect(validSubmoduleAddDefaultPath('./a\\..\\-x')).toBe(true);
    expect(validSubmoduleAddGuessedUnforcedName('./a\\..\\-x')).toBe(false);
    expect(validSubmoduleAddGuessedUnforcedName('./up')).toBe(true);
  });

  it('checks an explicit path under one platform reading', () => {
    expect(validSubmoduleAddPathName('./a\\..\\-x')).toBe(true);
    expect(validSubmoduleAddUnforcedPath('./a\\..\\-x')).toBe(true);
    expect(validSubmoduleAddUnforcedPathName('./a\\..\\-x')).toBe(false);
    expect(validSubmoduleAddUnforcedPathName('new')).toBe(true);
    expect(validSubmoduleAddUnforcedPathName('/abs')).toBe(true);
  });

  it('applies check_submodule_name to --name', () => {
    for (const name of ['n', 'a/b', 'a..b', '..a']) {
      expect(validSubmoduleName(name), name).toBe(true);
    }
    for (const name of ['', '..', 'a/..', '../a', 'a\\..\\b']) {
      expect(validSubmoduleName(name), name).toBe(false);
    }
  });
});

describe('submodule add path', () => {
  it('normalizes in place like normalize_path_copy', () => {
    expect(normalizeSubmodulePath('./a//b/./c/', false)).toEqual({ escapes: false, path: 'a/b/c' });
    expect(normalizeSubmodulePath('a/..', false)).toEqual({ escapes: false, path: '' });
    expect(normalizeSubmodulePath('../x', false)).toEqual({ escapes: true, path: '../x' });
    // The copy stops half-way and leaves the written prefix over the original text.
    expect(normalizeSubmodulePath('./a/../../x', false)).toEqual({
      escapes: true,
      path: 'a/a/../../x',
    });
    expect(normalizeSubmodulePath('a\\..\\..\\x', false).escapes).toBe(false);
    expect(normalizeSubmodulePath('a\\..\\..\\x', true).escapes).toBe(true);
  });

  it('refuses the paths Git refuses on every platform', () => {
    for (const path of ['new', 'new/', './a/../../x', '/abs', 'c:/x', 'a\\..\\..\\x']) {
      expect(validSubmoduleAddPath(path), path).toBe(true);
    }
    for (const path of ['', '.', './', 'a/..', '..', '../x', 'a//../../x', 'x/./../../y']) {
      expect(validSubmoduleAddPath(path), path).toBe(false);
    }
    expect(validSubmoduleAddPathName('./a/../../x')).toBe(false);
    expect(validSubmoduleAddPathName('new')).toBe(true);
    for (const path of ['-x', './-x', 'a/../-x', '-v']) {
      expect(validSubmoduleAddUnforcedPath(path), path).toBe(false);
    }
    expect(validSubmoduleAddUnforcedPath('-x/..')).toBe(true);
  });
});
