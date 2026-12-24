/**
 * Redaction of credentials from the argv that errors and audit events report.
 *
 * A URL may carry a user name and password or token (`https://user:token@host/repo.git`), and
 * `http.extraHeader` usually carries an `Authorization` header. Git hides the URL credentials in
 * its own messages, but type-git reports the argv it spawned. The reported copy replaces them
 * with `***`; the spawned argv is unchanged.
 *
 * Only the argv is redacted. Git's own output (`stderr`, trace lines from `onTrace`), proxy
 * credentials written without a scheme (`user:pass@proxy`) and an inline `credential.helper`
 * script are reported as they are.
 */

/** The text that replaces a redacted credential. */
export const REDACTED = '***';

/** A config key that holds an HTTP header: `http.extraHeader` or `http.<url>.extraHeader`. */
function isExtraHeaderKey(key: string): boolean {
  const lower = key.toLowerCase();
  return lower.startsWith('http.') && lower.endsWith('.extraheader');
}

/** The `-c` / `--config` prefix of a joined config word, or `''`. */
function configPrefix(word: string): string {
  if (word.startsWith('--config=')) {
    return '--config=';
  }
  if (word.startsWith('-c') && !word.startsWith('--')) {
    return '-c';
  }
  return '';
}

/** Replace the value of a `<key>=<value>` word (optionally after `-c` / `--config=`). */
function redactHeaderAssignment(word: string): string {
  for (const prefix of new Set([configPrefix(word), ''])) {
    const rest = word.slice(prefix.length);
    const equals = rest.indexOf('=');
    if (equals > 0 && isExtraHeaderKey(rest.slice(0, equals))) {
      return `${word.slice(0, prefix.length + equals + 1)}${REDACTED}`;
    }
  }
  return word;
}

/**
 * Replace the user information of every `<scheme>://<userinfo>@` in `word`. The user information
 * runs to the last `@` before the next `/` (or the next `://`), so a password that itself contains
 * `@` is covered.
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
    let authorityEnd = nextSlash === -1 ? word.length : nextSlash;
    if (nextMarker !== -1 && nextMarker < authorityEnd) {
      authorityEnd = nextMarker;
    }
    const at = word.slice(authorityStart, authorityEnd).lastIndexOf('@');
    const hasScheme = marker > 0 && SCHEME_CHARACTER.test(word[marker - 1] as string);
    if (at !== -1 && hasScheme) {
      result += `${word.slice(index, authorityStart)}${REDACTED}@`;
      index = authorityStart + at + 1;
    }
    marker = nextMarker;
  }
  return result + word.slice(index);
}

/** A character that can end a URL scheme. */
const SCHEME_CHARACTER = /[a-z0-9+.-]/i;

/** Return `word` with URL user information and `http.extraHeader` values replaced by `***`. */
export function redactArgvWord(word: string): string {
  return redactUrlUserinfo(redactHeaderAssignment(word));
}

/**
 * Return a copy of `argv` with {@link redactArgvWord} applied to every word, and the word after a
 * bare `http.extraHeader` key (as `git config <key> <value>` takes it) replaced by `***`.
 */
export function redactArgv(argv: readonly string[]): string[] {
  return argv.map((word, index) => {
    const previous = index > 0 ? (argv[index - 1] as string) : undefined;
    if (previous !== undefined && isExtraHeaderKey(previous)) {
      return REDACTED;
    }
    return redactArgvWord(word);
  });
}
