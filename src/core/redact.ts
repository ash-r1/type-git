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
 * (`user:pass@proxy`), an inline `credential.helper` script and passwords that Git takes as
 * plain values (`send-email --smtp-pass`, `sendemail.smtpPass`, `imap.pass`).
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
  // Searched in the word itself, not a lowercased copy, whose length can differ.
  const mention = EXTRA_HEADER.exec(word);
  if (mention === null) {
    return word;
  }
  // A shell command in one word (as passed to `submodule foreach`) can place a header value
  // anywhere around the key, and a `--default` value or `--value` pattern before it.
  if (WHITE_SPACE.test(word.slice(0, mention.index))) {
    return REDACTED;
  }
  // The first `.extraheader=` that an `http.` precedes (the `.` may be the one that ends `http.`).
  const http = word.search(HTTP_PREFIX);
  if (http !== -1) {
    EXTRA_HEADER_SUFFIX.lastIndex = http + 4;
    const suffix = EXTRA_HEADER_SUFFIX.exec(word);
    if (suffix !== null) {
      return `${word.slice(0, suffix.index + suffix[0].length)}${REDACTED}`;
    }
  }
  // A key followed by a quote, white space or `=` (`'http.<url>.extraheader'='<value>'`).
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

/** `extraheader`, anywhere in a word. */
const EXTRA_HEADER = /extraheader/i;

/** White space. */
const WHITE_SPACE = /\s/;

/**
 * An extraHeader key followed by an optional quote and white space, or by a quote and `=`.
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
    if (
      marker > 0 &&
      SCHEME_CHARACTER.test(word[marker - 1] as string) &&
      !FILE_SCHEME.test(word.slice(Math.max(0, marker - 5), marker))
    ) {
      return `${word.slice(0, marker + 3)}${REDACTED}${word.slice(lastAt)}`;
    }
    marker = word.indexOf('://', marker + 3);
  }
  return word;
}

/** The end of a `file:` scheme, which carries no user information. */
const FILE_SCHEME = /(?:^|[^a-z0-9+.-])file$/i;

/** A character that can end a URL scheme. */
const SCHEME_CHARACTER = /[a-z0-9+.-]/i;

/**
 * Return `message` with URL user information replaced by `***`, by the rule of
 * {@link redactArgvWord}: from a scheme's `://` to the last `@` of the message. Text between a URL
 * and a later `@` is hidden with it.
 */
export function redactMessageUrls(message: string): string {
  return redactUrlUserinfo(message);
}

/** Return `word` with URL user information and `http.extraHeader` values replaced by `***`. */
export function redactArgvWord(word: string): string {
  const redacted = redactHeaderAssignment(word);
  // `credential.<url>.<name>=<value>` (as a credential plan adds with `-c`): the URL and the value
  // are read apart, so an `@` in a user name or a helper path does not hide the key.
  const credential = redacted.search(CREDENTIAL_PREFIX);
  if (credential !== -1) {
    CREDENTIAL_NAME.lastIndex = credential;
    const name = CREDENTIAL_NAME.exec(redacted);
    if (name !== null) {
      const end = name.index + name[0].length;
      return redactUrlUserinfo(redacted.slice(0, end)) + redactUrlUserinfo(redacted.slice(end));
    }
  }
  return redactUrlUserinfo(redacted);
}

/** `credential.`, which starts a credential key. */
const CREDENTIAL_PREFIX = /credential\./i;

/** The variable of a `credential.<url>.<name>=` assignment. */
const CREDENTIAL_NAME = /\.(?:username|helper|usehttppath)=/gi;

/**
 * Return a copy of `argv` with {@link redactArgvWord} applied to every word. After a word that is
 * a bare `http.extraHeader` key (as `git config <key> <value> [<value-pattern>]` takes it), every
 * later word is replaced by `***`, and so is the pattern of a `--value=<pattern>` word.
 */
export function redactArgv(argv: readonly string[]): string[] {
  const config = argv.indexOf('config');
  // In a `git config` call with a name pattern, the pattern counts as a key: it can match an
  // extraHeader key without spelling it, and the words after it are a value pattern.
  let afterPatternOption = false;
  const isKey = argv.map((word, index) => {
    const afterConfig = config !== -1 && index > config;
    if (afterConfig && NAME_PATTERN_OPTION.test(word)) {
      afterPatternOption = true;
      return false;
    }
    if (afterPatternOption && !word.startsWith('-')) {
      afterPatternOption = false;
      return true;
    }
    return isExtraHeaderKey(word, afterConfig);
  });
  const hasKey = isKey.includes(true);
  let afterKey = false;
  let afterValueOption = false;
  return argv.map((word, index) => {
    if (afterKey) {
      return REDACTED;
    }
    if (isKey[index]) {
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
function isExtraHeaderKey(word: string, afterConfig: boolean): boolean {
  // A key ends in `.extraheader`, even when its URL holds `=`. After a `config` word, any word
  // that names `extraheader` and is neither an option nor an assignment counts too, so a name
  // pattern (`git config --get-regexp '^http\..*extraheader$' <value-pattern>`) is covered.
  return (
    word.toLowerCase().endsWith('.extraheader') ||
    (afterConfig && EXTRA_HEADER.test(word) && !word.startsWith('-') && !word.includes('='))
  );
}

/** `--get-regexp` or `--regexp` (with `git config get`), whose name pattern can match any key. */
const NAME_PATTERN_OPTION = /^--(?:get-)?regexp$/;
