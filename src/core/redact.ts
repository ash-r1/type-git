/**
 * Redaction of credentials from what errors and audit events report.
 *
 * A URL may carry a user name and password or token (`https://user:token@host/repo.git`), and
 * `http.extraHeader` usually carries an `Authorization` header. type-git reports the argv it
 * spawned; the reported copy replaces these with `***`, and the spawned argv is unchanged.
 * The same is done to Git's messages that type-git reports for diagnosis: the message and
 * `stderr` of a `GitError`, the `stderr` of an audit `end` event and the trace lines passed to
 * `onTrace`. `stdout`, which is the command's data, is reported as it is.
 *
 * The message of a `GitArgumentError`, which can quote a refused value, has URL user information
 * replaced too. Not redacted: secrets in a URL query string, a password of digits followed by an
 * unencoded `/` (`user:123/4@host`, which reads as a port), proxy credentials written without a
 * scheme (`user:pass@proxy`) and an inline `credential.helper` script.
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
 * Replace the user information of every `<scheme>://<userinfo>@` in `word`. User information is
 * assumed when the part before the first `/` holds an `@`, or a `:` that is not a port. It then
 * runs to the last `@` before white space, so a password that holds `/`, `@`, `?`, `#` or `://`
 * is covered; an `@` later in the same URL (such as in its query) widens what is hidden.
 */
function redactUrlUserinfo(word: string): string {
  if (!word.includes('://')) {
    return word;
  }
  let result = '';
  let index = 0;
  let nextSlash = -2;
  // The first white space after the current URL, and the last `@` before it, found once per run.
  let segmentEnd = -2;
  let lastAt = -1;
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
    const authority = word.slice(authorityStart, authorityEnd);
    let at = -1;
    if (authority.includes('@') || (authority.includes(':') && !HOST_PORT.test(authority))) {
      // User information is present, and its password may itself hold `/`, `@`, `?`, `#` or
      // `://`: it runs to the last `@` before white space. This can also cover an `@` in the query,
      // which hides more than needed but never leaves a password.
      if (segmentEnd !== -1 && segmentEnd < authorityStart) {
        WHITE_SPACE.lastIndex = authorityStart;
        const space = WHITE_SPACE.exec(word);
        segmentEnd = space === null ? -1 : space.index;
        lastAt = word.lastIndexOf('@', (segmentEnd === -1 ? word.length : segmentEnd) - 1);
      }
      at = lastAt >= authorityStart ? lastAt - authorityStart : -1;
    }
    const hasScheme = marker > 0 && SCHEME_CHARACTER.test(word[marker - 1] as string);
    if (at !== -1 && hasScheme) {
      result += `${word.slice(index, authorityStart)}${REDACTED}@`;
      index = authorityStart + at + 1;
      // A URL inside the redacted part was redacted with it.
      marker = word.indexOf('://', index);
      continue;
    }
    marker = nextMarker;
  }
  return result + word.slice(index);
}

/** An authority that is a host (name or bracketed IPv6) with a port, which holds no password. */
const HOST_PORT = /^(?:\[[^\]]*\]|[^:[\]]*)(?::\d*)?$/;

/** White space, searched from a position. */
const WHITE_SPACE = /\s/g;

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
    // `git config --value=<pattern>` (or `--val=`, or `--value <pattern>`) names an old value,
    // and `--default <value>` the value to print when the key is unset.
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

/**
 * `--value` or `--default`, or an abbreviation of them down to `--v` or `--de`, alone or with
 * `=<value>`.
 */
const VALUE_OPTION = /^--(?:v(?:a(?:l(?:ue?)?)?)?|de(?:f(?:a(?:u(?:lt?)?)?)?)?)(?:=|$)/;

/** Whether `word` is a bare `http.extraHeader` or `http.<url>.extraHeader` key. */
function isExtraHeaderKey(word: string): boolean {
  const lower = word.toLowerCase();
  return lower.startsWith('http.') && lower.endsWith('.extraheader');
}

/**
 * Return `text`, a message or trace line, with URL user information and `http.extraHeader` values
 * replaced by `***`. A URL ends at white space or a quote; an `http.extraHeader` value runs to the
 * next quote or the end of the line.
 */
export function redactText(text: string): string {
  if (!(text.includes('://') || /extraheader=/i.test(text))) {
    return text;
  }
  return text
    .replace(TEXT_HEADER_ASSIGNMENT, (_match, key: string) => `${key}${REDACTED}`)
    .replace(TEXT_URL_TOKEN, (token) => redactUrlUserinfo(token));
}

/** An `http.extraHeader` or `http.<url>.extraHeader` assignment in a text, with its value. */
const TEXT_HEADER_ASSIGNMENT = /(http\.(?:[^\s'"=]*\.)?extraheader=)[^'"\r\n]*/gi;

/** A run of characters that can be part of a URL in a text: up to white space or a quote. */
const TEXT_URL_TOKEN = /[^\s'"`<>]*:\/\/[^\s'"`<>]*/g;
