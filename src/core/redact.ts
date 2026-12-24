/**
 * Redaction of credentials from the argv that errors and audit events report.
 *
 * A URL may carry a user name and password or token (`https://user:token@host/repo.git`), and
 * `http.extraHeader` usually carries an `Authorization` header. Git hides the URL credentials in
 * its own messages, but type-git reports the argv it spawned. The reported copy replaces them
 * with `***`; the spawned argv is unchanged.
 */

/** A URL scheme followed by user information, anywhere in an argv word. */
const URL_USERINFO_PATTERN = /([a-z][a-z0-9+.-]*:\/\/)[^/@\s?#]+@/gi;

/** A `-c` / config word that sets `http.extraHeader` or `http.<url>.extraHeader`. */
const EXTRA_HEADER_PATTERN = /^(http(?:\..*)?\.extraheader=).+$/is;

/** The text that replaces a redacted credential. */
export const REDACTED = '***';

/** Return `word` with URL user information and `http.extraHeader` values replaced by `***`. */
export function redactArgvWord(word: string): string {
  return word
    .replace(EXTRA_HEADER_PATTERN, `$1${REDACTED}`)
    .replace(URL_USERINFO_PATTERN, `$1${REDACTED}@`);
}

/** Return a copy of `argv` with {@link redactArgvWord} applied to every word. */
export function redactArgv(argv: readonly string[]): string[] {
  return argv.map(redactArgvWord);
}
