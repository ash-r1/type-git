/**
 * Redaction of credentials from the argv that errors and audit events report.
 *
 * A URL may carry a user name and password or token (`https://user:token@host/repo.git`), and
 * `http.extraHeader` usually carries an `Authorization` header. type-git reports the argv it
 * spawned; the reported copy replaces these with `***`, and the spawned argv is unchanged.
 *
 * The message of a `GitArgumentError`, which can quote a refused value, has URL user information
 * replaced too. Git's own output (`stderr`, `stdout`, trace lines from `onTrace`), which hides
 * URL credentials in many but not all messages, is reported as it is, and so are secrets in a URL
 * query string with no `@` after them, proxy credentials written without a scheme
 * (`user:pass@proxy`) and an inline `credential.helper` script.
 */

/** The text that replaces a redacted credential. */
export const REDACTED = '***';

/**
 * Replace the value of a word that sets `http.extraHeader` or `http.<url>.extraHeader`: whatever
 * precedes the key (`-c`, `--config=`, an abbreviation such as `--conf=`, or a cluster of short
 * options such as `-qc`), everything after `.extraheader=` is replaced.
 */
function redactHeaderAssignment(word: string): string {
  if (CONFIG_ENV_PREFIX.test(word)) {
    return word;
  }
  // Searched in the word itself, not a lowercased copy, whose length can differ. The first
  // `.extraheader=` that an `http.` precedes (the `.` may be the one that ends `http.`).
  const http = word.search(HTTP_PREFIX);
  if (http !== -1) {
    EXTRA_HEADER_SUFFIX.lastIndex = http + 4;
    const suffix = EXTRA_HEADER_SUFFIX.exec(word);
    if (suffix !== null) {
      return `${word.slice(0, suffix.index + suffix[0].length)}${REDACTED}`;
    }
  }
  // A shell command in one word (`git config 'http.<url>.extraheader' '<value>'`, as passed to
  // `submodule foreach`): everything after a key followed by a quote or white space.
  const key = EXTRA_HEADER_IN_COMMAND.exec(word);
  if (key !== null) {
    return `${word.slice(0, key.index + key[0].length)}${REDACTED}`;
  }
  return word;
}

/** The end of an `http.extraHeader` assignment, up to its value, in any case. */
const EXTRA_HEADER_SUFFIX = /\.extraheader=/gi;

/** The `http.` that starts the key, in any case. */
const HTTP_PREFIX = /http\./i;

/**
 * An extraHeader key in a shell command, followed by an optional quote and white space, or by a
 * quote and `=` (`'http.<url>.extraheader'='<value>'`).
 */
const EXTRA_HEADER_IN_COMMAND = /extraheader(?:['"]?\s|['"]=)/i;

/** `--config-env=<key>=<variable>` names an environment variable, not a value. */
const CONFIG_ENV_PREFIX = /^--config-env=/i;

/**
 * Replace the user information of every `<scheme>://<userinfo>@` in `word`. The user information
 * runs to the last `@` in the word, so a password that holds `/`, `@`, `?`, `#`, `://` or white
 * space is covered, and so is user information after a third slash (`https:///user:pw@host`).
 * An `@` later in the word (in a path, a query or another URL) widens what is hidden: the
 * reported copy can hide more than the credentials, never less.
 */
function redactUrlUserinfo(word: string): string {
  const lastAt = word.lastIndexOf('@');
  if (lastAt === -1) {
    return word;
  }
  let marker = word.indexOf('://');
  while (marker !== -1 && marker + 3 <= lastAt) {
    if (marker > 0 && SCHEME_CHARACTER.test(word[marker - 1] as string)) {
      return `${word.slice(0, marker + 3)}${REDACTED}${word.slice(lastAt)}`;
    }
    marker = word.indexOf('://', marker + 3);
  }
  return word;
}

/** A character that can end a URL scheme. */
const SCHEME_CHARACTER = /[a-z0-9+.-]/i;

/**
 * Return `message` with the user information of each URL replaced by `***`. A double-quoted
 * string (as `JSON.stringify` writes a refused value) is one token, so a password with white space
 * or an escaped quote is covered; elsewhere a URL ends at white space or a quote, so an `@` later
 * in the message does not widen what is hidden.
 */
export function redactMessageUrls(message: string): string {
  if (!message.includes('://')) {
    return message;
  }
  let result = '';
  let index = 0;
  QUOTED_STRING.lastIndex = 0;
  for (let quoted = QUOTED_STRING.exec(message); quoted !== null; ) {
    result += redactProse(message.slice(index, quoted.index)) + redactUrlUserinfo(quoted[0]);
    index = quoted.index + quoted[0].length;
    quoted = QUOTED_STRING.exec(message);
  }
  return result + redactProse(message.slice(index));
}

/**
 * A double-quoted string with backslash escapes. An unclosed one runs to the end, so the search
 * never rescans the rest of the message.
 */
const QUOTED_STRING = /"(?:[^"\\]|\\.)*(?:"|\\?$)/g;

/** Redact URL user information in text outside quotes, one token at a time. */
function redactProse(text: string): string {
  if (!text.includes('://')) {
    return text;
  }
  return text
    .split(MESSAGE_TOKEN_BOUNDARY)
    .map((token) => redactUrlUserinfo(token))
    .join('');
}

/** White space and quotes, kept as tokens of their own by `split`. */
const MESSAGE_TOKEN_BOUNDARY = /([\s'"`]+)/;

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
 * `--value` or `--default`, or an abbreviation of them down to `--v` or `--d`, alone or with
 * `=<value>`.
 */
const VALUE_OPTION = /^--(?:v(?:a(?:l(?:ue?)?)?)?|d(?:e(?:f(?:a(?:u(?:lt?)?)?)?)?)?)(?:=|$)/;

/** Whether `word` is a bare `http.extraHeader` or `http.<url>.extraHeader` key. */
function isExtraHeaderKey(word: string): boolean {
  // `http` and `extraheader` at the ends also cover a name pattern (`git config --get-regexp
  // 'http\..*\.extraheader' <value-pattern>`).
  const lower = word.toLowerCase();
  return lower.startsWith('http') && lower.endsWith('extraheader');
}
