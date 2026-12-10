/**
 * Repository words of `git submodule add` (builtin/submodule--helper.c:module_add, Git 2.55.0).
 * Git on Windows also reads "\\" as a directory separator. A word is refused only when Git
 * refuses it with either reading, so that no spelling valid on one platform is refused.
 */
const isDirSep = (c: string | undefined, windows = true): boolean =>
  c === '/' || (windows && c === '\\');

/** module_add accepts a relative URL (./ or ../), an absolute path, or a word with a colon. */
export function validSubmoduleAddRepository(repo: string): boolean {
  return /^\.\.?[/\\]/.test(repo) || isDirSep(repo[0]) || repo.includes(':');
}

/** Git's isspace (git-compat-util.h sane_ctype): space, tab, newline and carriage return only. */
const isSpace = (c: string | undefined): boolean => c !== undefined && /^[ \t\n\r]$/.test(c);
const isDigit = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9';

/**
 * git_url_basename(repo, 0, 0) of dir.c, the path module_add uses without a path operand;
 * `windows` selects whether "\\" is a directory separator. undefined is the die.
 */
export function gitUrlBasename(repo: string, windows: boolean): string | undefined {
  let end = repo.length;
  const scheme = repo.indexOf('://');
  let start = scheme < 0 ? 0 : scheme + 3;
  for (let i = start; i < end && !isDirSep(repo[i], windows); i += 1) {
    if (repo[i] === '@') {
      start = i + 1;
    }
  }
  while (start < end && (isDirSep(repo[end - 1], windows) || isSpace(repo[end - 1]))) {
    end -= 1;
  }
  if (end - start > 5 && isDirSep(repo[end - 5], windows) && repo.slice(end - 4, end) === '.git') {
    end -= 5;
    while (start < end && isDirSep(repo[end - 1], windows)) {
      end -= 1;
    }
  }
  const host = repo.slice(start, end);
  if (!host.includes('/') && host.includes(':')) {
    let ptr = end;
    while (start < ptr && isDigit(repo[ptr - 1]) && repo[ptr - 1] !== ':') {
      ptr -= 1;
    }
    if (start < ptr && repo[ptr - 1] === ':') {
      end = ptr - 1;
    }
  }
  let ptr = end;
  while (start < ptr && !isDirSep(repo[ptr - 1], windows) && repo[ptr - 1] !== ':') {
    ptr -= 1;
  }
  start = ptr;
  if (end - start >= 4 && repo.slice(end - 4, end) === '.git') {
    end -= 4;
  }
  if (end === start || (end - start === 1 && repo[start] === '/')) {
    return undefined;
  }
  // Control characters become spaces; runs of whitespace collapse to one space, and leading
  // and trailing whitespace is removed.
  let name = '';
  let previousSpace = true;
  for (const raw of repo.slice(start, end)) {
    const c = raw.charCodeAt(0) < 0x20 ? ' ' : raw;
    if (isSpace(c)) {
      if (previousSpace) {
        continue;
      }
      previousSpace = true;
    } else {
      previousSpace = false;
    }
    name += c;
  }
  return previousSpace && name.length > 0 ? name.slice(0, -1) : name;
}

/** The names git_url_basename guesses under the POSIX and the Windows directory separators. */
function guessedNames(repo: string): (string | undefined)[] {
  return [false, true].map((windows) => gitUrlBasename(repo, windows));
}

/**
 * Whether one platform's guess passes every check that applies together with `extra`. A guess
 * that no platform can use as a path (none, empty, "." or "..") is left to the guessable-path
 * and guessed-path checks, so each repository is refused by the check that names its cause.
 */
function consistentGuess(repo: string, extra: (name: string) => boolean): boolean {
  const usable = guessedNames(repo).filter(
    (name): name is string => name !== undefined && name !== '' && name !== '.' && name !== '..',
  );
  return usable.length === 0 || usable.some(extra);
}

/**
 * Without a path operand and without --force, module_add checks the guessed path with an
 * internal `git add --dry-run` that has no "--": a guess starting with "-" is refused like an
 * explicit path (see validSubmoduleAddUnforcedPath, a restriction where git add takes it as
 * one of its own options). The same platform's guess must also be a usable path.
 */
export function validSubmoduleAddDefaultPath(repo: string): boolean {
  const names = guessedNames(repo);
  if (!names.some((name) => name !== undefined && name !== '')) {
    return false;
  }
  return consistentGuess(repo, (name) => !name.startsWith('-'));
}

/** git_url_basename dies when it cannot guess a name ("No directory name could be guessed"). */
export function validSubmoduleAddGuessablePath(repo: string): boolean {
  return guessedNames(repo).some((name) => name !== undefined && name !== '');
}

/**
 * A guessed "." normalizes to an empty pathspec and a guessed ".." leaves the work tree. Git
 * runs on one platform, so the guess must be usable under the same separators that made it
 * guessable; when no platform can guess at all, the guessable-path check refuses instead.
 */
export function validSubmoduleAddGuessedPath(repo: string): boolean {
  const names = guessedNames(repo);
  return (
    names.every((name) => name === undefined || name === '') ||
    names.some((name) => name !== undefined && name !== '' && name !== '.' && name !== '..')
  );
}

/**
 * Without --name the guessed path is the submodule name (check_submodule_name). The name and
 * the path checks must pass under the same platform's guess: `./a\..\.` guesses `a\..\.` with
 * "/" (a usable path but not a valid name) and "." with "\" (a valid name but not a usable
 * path), so Git refuses it on every platform.
 */
export function validSubmoduleAddGuessedName(repo: string): boolean {
  return consistentGuess(repo, validSubmoduleName);
}

/**
 * Without --name and without --force both the name and the leading "-" checks apply, and they
 * too must pass under one platform's guess: `./a\..\-x` guesses `a\..\-x` with "/" (no
 * leading "-" but not a valid name) and `-x` with "\" (a valid name with a leading "-").
 */
export function validSubmoduleAddGuessedUnforcedName(repo: string): boolean {
  return consistentGuess(repo, (name) => validSubmoduleName(name) && !name.startsWith('-'));
}

/**
 * check_submodule_name (submodule-config.c): a name is not empty and has no ".." path
 * component, with "/" and "\\" as separators on every platform.
 */
export function validSubmoduleName(name: string): boolean {
  return name !== '' && !name.split(/[/\\]/).includes('..');
}

/**
 * normalize_path_copy (path.c) as module_add runs it in place on a relative path, followed by
 * strip_dir_trailing_slashes (dir.c). When the path climbs above the work tree the copy stops
 * (escapes) and the buffer keeps what was written so far over the original text.
 */
export function normalizeSubmodulePath(
  path: string,
  windows: boolean,
): { escapes: boolean; path: string } {
  const sep = (c: string | undefined): boolean => isDirSep(c, windows);
  const buf = path.split('');
  let src = 0;
  let dst = 0;
  const skip = (): void => {
    while (sep(buf[src])) {
      src += 1;
    }
  };
  const strip = (text: string): string => {
    let end = text.length;
    while (end > 1 && sep(text[end - 1])) {
      end -= 1;
    }
    return text.slice(0, end);
  };
  skip();
  for (;;) {
    let up = false;
    if (buf[src] === '.') {
      if (buf[src + 1] === undefined) {
        src += 1;
      } else if (sep(buf[src + 1])) {
        src += 2;
        skip();
        continue;
      } else if (buf[src + 1] === '.') {
        if (buf[src + 2] === undefined) {
          src += 2;
          up = true;
        } else if (sep(buf[src + 2])) {
          src += 3;
          skip();
          up = true;
        }
      }
    }
    if (up) {
      dst -= 1;
      if (dst <= 0) {
        return { escapes: true, path: strip(buf.join('')) };
      }
      while (dst > 0 && buf[dst - 1] !== '/') {
        dst -= 1;
      }
      continue;
    }
    let c = buf[src++];
    while (c !== undefined && !sep(c)) {
      buf[dst++] = c;
      c = buf[src++];
    }
    if (c === undefined) {
      break;
    }
    buf[dst++] = '/';
    while (sep(c)) {
      c = buf[src++];
    }
    src -= 1;
  }
  return { escapes: false, path: strip(buf.slice(0, dst).join('')) };
}

const isAbsolute = (path: string, windows: boolean): boolean =>
  isDirSep(path[0], windows) || (windows && /^[A-Za-z]:/.test(path));

/** The path module_add works with under one platform reading, or undefined for an absolute one. */
function addPath(path: string, windows: boolean): string | undefined {
  return isAbsolute(path, windows) ? undefined : normalizeSubmodulePath(path, windows).path;
}

/**
 * The path operand of `submodule add`: after the in-place normalization the index lookup
 * (die_on_index_match) parses it as a pathspec, which refuses an empty string and a relative
 * path outside the work tree. Absolute paths depend on where the work tree is and are left to
 * Git.
 */
export function validSubmoduleAddPath(path: string): boolean {
  return [false, true].some((windows) => {
    const normalized = addPath(path, windows);
    return (
      normalized === undefined ||
      (normalized !== '' && !normalizeSubmodulePath(normalized, windows).escapes)
    );
  });
}

/**
 * Whether one platform's reading of an explicit path passes every check that applies together
 * with `extra`. An absolute reading is left to Git. A path that no platform reads as usable is
 * left to the path check, so each path is refused by the check that names its cause.
 */
function consistentPath(path: string, extra: (normalized: string) => boolean): boolean {
  const usable = [false, true]
    .map((windows) => ({ windows, normalized: addPath(path, windows) }))
    .filter(
      ({ windows, normalized }) =>
        normalized === undefined ||
        (normalized !== '' && !normalizeSubmodulePath(normalized, windows).escapes),
    );
  return (
    usable.length === 0 ||
    usable.some(({ normalized }) => normalized === undefined || extra(normalized))
  );
}

/**
 * Without --name the normalized path is the submodule name, so check_submodule_name applies
 * to the same platform reading that makes the path usable.
 */
export function validSubmoduleAddPathName(path: string): boolean {
  return consistentPath(path, validSubmoduleName);
}

/**
 * Without --force the normalized path goes to an internal `git add --dry-run` with no "--".
 * A path starting with "-" fails there unless git add happens to parse it as one of its own
 * options (such as -v or --verbose); type-git refuses every such path (a restriction).
 */
export function validSubmoduleAddUnforcedPath(path: string): boolean {
  return consistentPath(path, (normalized) => !normalized.startsWith('-'));
}

/**
 * Without --name and without --force the name and the leading "-" checks must pass under the
 * same reading: `./a\..\-x` is `a\..\-x` with "/" (not a valid name) and `-x` with "\"
 * (a leading "-"), and Git refuses it on every platform.
 */
export function validSubmoduleAddUnforcedPathName(path: string): boolean {
  return consistentPath(
    path,
    (normalized) => validSubmoduleName(normalized) && !normalized.startsWith('-'),
  );
}
