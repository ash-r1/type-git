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
 * (`user:pass@proxy`), an inline `credential.helper` script and a password given to
 * `send-email --smtp-pass`. In a `git config` call every word after the name is hidden.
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
  // The last mention: a shell command in one word (as passed to `submodule foreach`) can place a
  // header value anywhere around a key, and a `--default` value or `--value` pattern before it.
  let mention: RegExpExecArray | null = null;
  EXTRA_HEADERS.lastIndex = 0;
  for (let match = EXTRA_HEADERS.exec(word); match !== null; ) {
    mention = match;
    match = EXTRA_HEADERS.exec(word);
  }
  if (mention === null) {
    return word;
  }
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

/** Every `extraheader` in a word. */
const EXTRA_HEADERS = /extraheader/gi;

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
  // A header assignment and URL user information in one word: either can sit inside the other
  // (a password that holds `http.extraheader=`), so the whole word is hidden.
  if (redacted !== word && redactUrlUserinfo(word) !== word) {
    return REDACTED;
  }
  // `credential.<url>.<name>=<value>` (as a credential plan adds with `-c`): the URL and the value
  // are read apart, so an `@` in a user name or a helper path does not hide the key.
  const credential = redacted.search(CREDENTIAL_PREFIX);
  if (credential !== -1) {
    // The first match, when the URL before it is a bare host: a password cannot sit in a host,
    // and a later match can sit in the value (a helper command with its own URL).
    CREDENTIAL_NAME.lastIndex = credential;
    const name = CREDENTIAL_NAME.exec(redacted);
    if (
      name !== null &&
      hostOnly(redacted.slice(0, name.index)) &&
      !nameAfterAt(redacted, name.index + name[0].length)
    ) {
      const end = name.index + name[0].length;
      return redactUrlUserinfo(redacted.slice(0, end)) + redactUrlUserinfo(redacted.slice(end));
    }
  }
  return redactUrlUserinfo(redacted);
}

/**
 * Whether the URL in a credential key (`credential.<url>`) holds neither `:` nor `@`, so that no
 * part of a password can sit in it. A port is not accepted: `user:<digits>` would read as one.
 */
function hostOnly(key: string): boolean {
  const marker = key.indexOf('://');
  return marker === -1 || !USER_INFO_CHARACTER.test(key.slice(marker + 3));
}

/** `:` or `@`, which a bare host and path do not hold. */
const USER_INFO_CHARACTER = /[:@]/;

/**
 * Whether another credential name follows an `@` after `from`: the URL's user information then
 * ran past the first name (`credential.https://<token>.helper=x@host.helper=store`).
 */
function nameAfterAt(word: string, from: number): boolean {
  const at = word.indexOf('@', from);
  if (at === -1) {
    return false;
  }
  CREDENTIAL_NAME.lastIndex = at;
  return CREDENTIAL_NAME.test(word);
}

/** `credential.` at the start of a word, after `-c` or `--config=` if any. */
const CREDENTIAL_PREFIX = /^(?:-c|--config=)?credential\./i;

/** The variable of a `credential.<url>.<name>=` assignment. */
const CREDENTIAL_NAME = /\.(?:username|helper|usehttppath)=/gi;

/**
 * Return a copy of `argv` with {@link redactArgvWord} applied to every word. In a `git config`
 * call, every word after the name (the key or name pattern) is replaced by `***`, whatever the key,
 * and so is a `--value` or `--default` value before it: a value pattern can match a header without
 * naming one. Elsewhere, every word after a bare `http.<url>.extraHeader` key is replaced.
 */
export function redactArgv(argv: readonly string[]): string[] {
  const config = configIndex(argv);
  const result: string[] = [];
  let afterKey = false;
  let afterName = false;
  let subcommand = true;
  let valueNext = false;
  let afterSeparator = false;
  for (const [index, word] of argv.entries()) {
    if (afterKey || afterName || valueNext) {
      valueNext = false;
      result.push(REDACTED);
      continue;
    }
    if (config === -1 || index <= config) {
      afterKey = word.toLowerCase().endsWith('.extraheader');
      result.push(redactArgvWord(word));
      continue;
    }
    if (afterSeparator) {
      afterName = true;
    } else if (word === '--') {
      afterSeparator = true;
      subcommand = false;
    } else if (word.startsWith('-') && word !== '-') {
      // Git reads a subcommand only as the first word after `config`.
      subcommand = false;
      if (VALUE_OPTION.test(word)) {
        const equals = word.indexOf('=');
        if (equals !== -1) {
          result.push(`${word.slice(0, equals + 1)}${REDACTED}`);
          continue;
        }
        valueNext = true;
      }
    } else if (subcommand && CONFIG_SUBCOMMAND.test(word)) {
      subcommand = false;
    } else {
      // The first other word is the name, or the argument of an option such as `--file`: either
      // way, what follows is hidden, so a name taken for an argument is hidden rather than shown.
      afterName = true;
    }
    result.push(redactArgvWord(word));
  }
  return result;
}

/**
 * The index of the command word when it is `config`, or -1. Git's global options before it (and
 * the arguments of `-c`, `-C`, `--git-dir`, `--work-tree`, `--namespace`, `--super-prefix`,
 * `--attr-source`, `--config-env` and `--shallow-file`) are skipped, and so is a first word that
 * names the program.
 */
function configIndex(argv: readonly string[]): number {
  let index = 0;
  let program = true;
  while (index < argv.length) {
    const word = argv[index] as string;
    if (GLOBAL_ARGUMENT_OPTION.test(word)) {
      index += 2;
    } else if (word.startsWith('-')) {
      index += 1;
    } else if (word === 'config') {
      return index;
    } else if (program && index === 0) {
      index += 1;
    } else {
      return -1;
    }
    program = false;
  }
  return -1;
}

/** A Git global option that takes the next word as its argument. */
const GLOBAL_ARGUMENT_OPTION =
  /^(?:-c|-C|--git-dir|--work-tree|--namespace|--super-prefix|--attr-source|--config-env|--shallow-file)$/;

/**
 * `--value` or `--default`, or an abbreviation of them down to `--v` or `--d`, alone or with
 * `=<value>`.
 */
const VALUE_OPTION = /^--(?:v(?:a(?:l(?:ue?)?)?)?|d(?:e(?:f(?:a(?:u(?:lt?)?)?)?)?)?)(?:=|$)/;

/** A `git config` subcommand (Git 2.46 and later), which precedes the name. */
const CONFIG_SUBCOMMAND = /^(?:list|get|set|unset|rename-section|remove-section|edit)$/;
