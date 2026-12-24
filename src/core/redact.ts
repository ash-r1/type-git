/**
 * Redaction of credentials from the argv that errors and audit events report.
 *
 * A URL may carry a user name and password or token (`https://user:token@host/repo.git`), and
 * `http.extraHeader` usually carries an `Authorization` header. type-git reports the argv it
 * spawned; the reported copy replaces these with `***`, and the spawned argv is unchanged.
 *
 * Only the argv is redacted. Git's own output (`stderr`, `stdout`, trace lines from `onTrace`),
 * which hides URL credentials in many but not all messages, is reported as it is, and so are
 * secrets in a URL query string, a URL password with an unencoded `/` (unless a `:` precedes
 * that `/` and is followed by something other than digits), proxy credentials written without
 * a scheme (`user:pass@proxy`) and an inline `credential.helper` script.
 */

/** The text that replaces a redacted credential. */
export const REDACTED = '***';

/**
 * Replace the value of a word that sets `http.extraHeader` or `http.<url>.extraHeader`: whatever
 * precedes the key (`-c`, `--config=`, an abbreviation such as `--conf=`, or a cluster of short
 * options such as `-qc`), everything after `.extraheader=` is replaced.
 */
function redactHeaderAssignment(word: string): string {
  // Searched in the word itself, not a lowercased copy, whose length can differ.
  const suffix = EXTRA_HEADER_SUFFIX.exec(word);
  if (
    suffix === null ||
    !HTTP_PREFIX.test(word.slice(0, suffix.index + 1)) ||
    CONFIG_ENV_PREFIX.test(word)
  ) {
    return word;
  }
  return `${word.slice(0, suffix.index + suffix[0].length)}${REDACTED}`;
}

/** The end of an `http.extraHeader` assignment, up to its value, in any case. */
const EXTRA_HEADER_SUFFIX = /\.extraheader=/i;

/** The `http.` that starts the key, in any case. */
const HTTP_PREFIX = /http\./i;

/** `--config-env=<key>=<variable>` names an environment variable, not a value. */
const CONFIG_ENV_PREFIX = /^--config-env=/i;

/**
 * Replace the user information of every `<scheme>://<userinfo>@` in `word`. The user information
 * runs to the last `@` before the next `/` (or the next `://`), so a password that itself contains
 * `@` is covered; when that part holds a `:` but no `@`, a password with an unencoded `/` is
 * assumed and the search continues to a space, `?`, `#` or the next URL.
 */
function redactUrlUserinfo(word: string): string {
  if (!word.includes('://')) {
    return word;
  }
  let result = '';
  let index = 0;
  let nextSlash = -2;
  let marker = word.indexOf('://');
  while (marker !== -1) {
    const authorityStart = marker + 3;
    const nextMarker = word.indexOf('://', authorityStart);
    // Read forward only: a slash found earlier is reused until the scan passes it.
    if (nextSlash !== -1 && nextSlash < authorityStart) {
      nextSlash = word.indexOf('/', authorityStart);
    }
    const markerEnd = nextMarker === -1 ? word.length : nextMarker;
    const authorityEnd = nextSlash === -1 || nextSlash > markerEnd ? markerEnd : nextSlash;
    let at = word.slice(authorityStart, authorityEnd).lastIndexOf('@');
    const authority = word.slice(authorityStart, authorityEnd);
    if (at === -1 && authority.includes(':') && !HOST_PORT.test(authority)) {
      // A password written with an unencoded `/`: the user information then runs to the last `@`
      // before a space, `?`, `#` or the next URL.
      const segment = word.slice(authorityStart, markerEnd);
      let length = segment.length;
      for (const stop of [' ', '?', '#']) {
        const found = segment.indexOf(stop);
        if (found !== -1 && found < length) {
          length = found;
        }
      }
      at = segment.slice(0, length).lastIndexOf('@');
    }
    const hasScheme = marker > 0 && SCHEME_CHARACTER.test(word[marker - 1] as string);
    if (at !== -1 && hasScheme) {
      result += `${word.slice(index, authorityStart)}${REDACTED}@`;
      index = authorityStart + at + 1;
    }
    marker = nextMarker;
  }
  return result + word.slice(index);
}

/** An authority that is a host (name or bracketed IPv6) with a port, which holds no password. */
const HOST_PORT = /^(?:\[[^\]]*\]|[^:[\]]*)(?::\d*)?$/;

/** A character that can end a URL scheme. */
const SCHEME_CHARACTER = /[a-z0-9+.-]/i;

/** Return `word` with URL user information and `http.extraHeader` values replaced by `***`. */
export function redactArgvWord(word: string): string {
  return redactUrlUserinfo(redactHeaderAssignment(word));
}

/**
 * Return a copy of `argv` with {@link redactArgvWord} applied to every word. After a word that is
 * a bare `http.extraHeader` key (as `git config <key> <value> [<value-pattern>]` takes it), every
 * later word is replaced by `***`, and so is the pattern of a `--value=<pattern>` word.
 */
export function redactArgv(argv: readonly string[]): string[] {
  const hasKey = argv.some(isExtraHeaderKey);
  let afterKey = false;
  let afterValueOption = false;
  return argv.map((word) => {
    if (afterKey) {
      return REDACTED;
    }
    if (isExtraHeaderKey(word)) {
      afterKey = true;
      // The key itself can name a URL with user information, and a word that ends like a key
      // can still be an assignment (`http.extraHeader=<value>.extraheader`).
      return redactArgvWord(word);
    }
    // `git config --value=<pattern>` (or `--val=`, or `--value <pattern>`) names an old value.
    if (hasKey && afterValueOption) {
      afterValueOption = false;
      return REDACTED;
    }
    if (hasKey && VALUE_OPTION.test(word)) {
      const equals = word.indexOf('=');
      if (equals === -1) {
        afterValueOption = true;
        return word;
      }
      return `${word.slice(0, equals + 1)}${REDACTED}`;
    }
    return redactArgvWord(word);
  });
}

/** `--value`, or an abbreviation of it down to `--v`, alone or with `=<pattern>`. */
const VALUE_OPTION = /^--v(?:a(?:l(?:ue?)?)?)?(?:=|$)/;

/** Whether `word` is a bare `http.extraHeader` or `http.<url>.extraHeader` key. */
function isExtraHeaderKey(word: string): boolean {
  const lower = word.toLowerCase();
  return lower.startsWith('http.') && lower.endsWith('.extraheader');
}
