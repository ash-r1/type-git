/**
 * Redaction of credentials from the argv that errors and audit events report.
 *
 * A URL may carry a user name and password or token (`https://user:token@host/repo.git`), and
 * `http.extraHeader` usually carries an `Authorization` header. type-git reports the argv it
 * spawned; the reported copy replaces these with `***`, and the spawned argv is unchanged.
 *
 * The message of a `GitArgumentError`, which can quote a refused value, has URL user information
 * replaced too. The message, `stderr`, `workdir` and `gitDir` of a `GitError`, the `stderr` of an
 * audit `end` event and the lines passed to `onTrace` have URL user information replaced word by
 * word, and the rest of a line after an `extraHeader` or curl `Send header:` mention; a GIT_TRACE
 * line keeps only the program and command of what it echoes. The query string of a URL
 * (`?access_token=...`, a presigned `X-Amz-Signature`) is replaced too, in all of these, and so is
 * the line a credential helper printed that Git quotes in `warning: invalid credential line: `
 * (a helper that prints a bare token), and the script of an inline `credential.helper` (`!...`)
 * and a `sendemail.smtpPass` value in argv, as are the values of `core.sshCommand`,
 * `core.gitProxy`, `imap.pass`, `imap.tunnel` and proxies (`http[.<url>].proxy`,
 * `remote.<name>.proxy`) set with `-c`. Every piece of an HTTP answer's body that git-lfs traces
 * (`trace git-lfs: HTTP: <piece>`, with the lines it goes on in and the copy GIT_CURL_VERBOSE
 * writes) is replaced, since a batch answer carries the tokens of its actions. A GIT_TRACE2_PERF row and a GIT_TRACE2_EVENT `argv`
 * keep only the program and command of the command line they echo. The `stdout` of an audit `end` event has URL user information, queries and
 * the values of the config keys above, `extraHeader` and credential helpers replaced (all of it
 * for a `git config` listing without `-z` that names one of them).
 * The `stdout` of a `GitError`, the results of `raw()` and other commands, and the streams passed
 * to progress callbacks are reported as they are, and so are proxy credentials written without a
 * scheme (`user:pass@proxy`) outside those config values and a password given to
 * `send-email --smtp-pass`. In a `git config` call every word after the name is hidden, and so is
 * every word of the command that `submodule foreach`, `bisect run` or `for-each-repo` runs.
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
  return redactUrlQuery(redactUserinfo(word));
}

/**
 * Replace the query of every `<scheme>://...?<query>` in `word`, up to white space or the quote that
 * closes a quoted URL: a
 * token in a query string (`?access_token=`, the signature of a presigned URL) is a credential as
 * much as user information is. A fragment after the query is hidden with it.
 */
function redactUrlQuery(word: string): string {
  if (!(word.includes('?') && word.includes('://'))) {
    return word;
  }
  // One pass: each `://` is looked at once, and the text after it is read up to its `?` or the
  // end of the URL once, also when the query is empty, so no part is read again from a later
  // start (a regular expression would retry from every `://` of a long word).
  let result = '';
  let done = 0;
  let from = 0;
  for (let sep = word.indexOf('://', from); sep !== -1; sep = word.indexOf('://', from)) {
    let scheme = sep;
    while (scheme > 0 && SCHEME_CHAR.test(word[scheme - 1] as string)) {
      scheme--;
    }
    while (scheme < sep && !SCHEME_START.test(word[scheme] as string)) {
      scheme++;
    }
    if (scheme === sep) {
      // No scheme before this `://`: a later one in the same word may start a URL.
      from = sep + 3;
      continue;
    }
    let at = sep + 3;
    while (at < word.length && !URL_END.test(word[at] as string) && word[at] !== '?') {
      at++;
    }
    from = at;
    const queryStart = at + 1;
    if (word[at] !== '?' || queryStart >= word.length || URL_END.test(word[queryStart] as string)) {
      continue;
    }
    // The query runs to white space; in a quoted URL (`'https://...'`, as Git quotes one in
    // `unable to access '...'`), to the last closing quote before it, so a quote inside an
    // unencoded value does not end it.
    let end = queryStart;
    while (end < word.length && !WHITE_SPACE.test(word[end] as string)) {
      end++;
    }
    const quote = word[scheme - 1];
    if (quote === "'" || quote === '"') {
      const closing = word.lastIndexOf(quote, end - 1);
      if (closing >= queryStart) {
        end = closing;
      }
    }
    result += `${word.slice(done, queryStart)}${REDACTED}`;
    done = end;
    from = end;
  }
  return done === 0 ? word : result + word.slice(done);
}

/** A character of a URL scheme, the one it starts with, and what ends a URL in a word. */
const SCHEME_CHAR = /[a-z0-9+.-]/i;
const SCHEME_START = /[a-z]/i;
const URL_END = /[\s'"]/;

function redactUserinfo(word: string): string {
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

/**
 * Return `text` (Git's standard error, a trace line or an error message) with URL user
 * information replaced by `***` in each white-space-separated word, by the rule of
 * {@link redactArgvWord}, the value after an `extraHeader` mention or a header that curl tracing
 * prints replaced too, and of a command line a trace line echoes only the program and its command
 * kept: the rest of the echo, however nested or quoted, is one `***`.
 */
export function redactText(text: string): string {
  // Within the request headers that libcurl's own verbose output prints (older Git under
  // GIT_CURL_VERBOSE): only the request line has the `> ` mark, and the header lines after it,
  // up to the empty line, are bare (`Authorization: Bearer ...`, `Cookie: ...`).
  let requestHeaders = false;
  const redactOne = ({ line, kind, prefix }: ClassifiedLine): string => {
    // A line inside an echo whose quote has not closed is part of that echo, whatever it looks
    // like (a Trace2 event line included).
    if (kind === 'continuation') {
      return `${REDACTED}${LINE_END.exec(line)?.[0] ?? ''}`;
    }
    const end = LINE_END.exec(line)?.[0] ?? '';
    const body = line.slice(0, line.length - end.length);
    if (requestHeaders) {
      const header = BARE_HEADER.exec(body);
      if (header !== null) {
        return `${header[0]}${REDACTED}${end}`;
      }
      if (FOLDED_HEADER.test(body)) {
        return `${REDACTED}${end}`;
      }
      requestHeaders = false;
    }
    if (LOCATION_QUERY.test(body)) {
      return redactLine(`${body.replace(LOCATION_QUERY, '$1?***')}${end}`);
    }
    if (CURL_REQUEST_LINE.test(body)) {
      requestHeaders = true;
      // The target is the path of the URL (the whole URL through a proxy), and its query can
      // carry a token as the URL's query does.
      const target = body.replace(REQUEST_TARGET_QUERY, '$1?***$2');
      return redactLine(`${target}${end}`);
    }
    if (TRACE2_EVENT.test(line)) {
      return redactTraceEvent(line);
    }
    if (kind === 'echo') {
      const echo = redactTraceEcho(line.slice(prefix, line.length - end.length));
      return `${line.slice(0, prefix)}${echo ?? REDACTED}${end}`;
    }
    if (kind === 'message') {
      const shell = SHELL_ERROR.exec(body);
      if (shell !== null) {
        return redactLine(`${REDACTED}${body.slice((shell[1] ?? '').length)}${end}`);
      }
    }
    return redactLine(line);
  };
  const classified = classifyLines(text);
  const mask = lfsBodyMask(classified);
  return classified
    .map((line, index) => {
      const { parts, end } = mask[index] as MaskedLine;
      if (parts === undefined) {
        return redactOne(line);
      }
      return parts
        .map((part, at) => {
          const partEnd = at === parts.length - 1 ? end : '';
          if (part.chunkStart !== undefined) {
            return `${part.text.slice(0, part.chunkStart)}${REDACTED}${partEnd}`;
          }
          if (part.hidden === part.text.length) {
            return part.text === '' ? partEnd : `${REDACTED}${partEnd}`;
          }
          const [own] = classifyLines(`${part.text.slice(part.hidden)}${partEnd}`);
          const redacted = own === undefined ? partEnd : redactOne(own);
          return part.hidden > 0 ? `${REDACTED}${redacted}` : redacted;
        })
        .join('');
    })
    .join('');
}

/**
 * An error of `sh` (dash) about a command Git ran through it, which starts with the command line
 * itself as `$0` (`sshpass -p <password> ssh: 1: sshpass: not found` for `core.sshCommand`,
 * GIT_SSH_COMMAND, an alias or a filter): group 1 is that command line, which holds a space.
 */
const SHELL_ERROR =
  /^(?!(?:fatal|error|warning|hint|remote|usage): )(\S*\s.*?): \d+: (?:[^\s:]+: (?:not found|Permission denied)|Syntax error: .*|cannot (?:open|create) .*)\r?$/;

/** A git-lfs trace line (`<time> trace git-lfs: ...`), also where it does not start a line. */
const LFS_TRACE_PART = /\d{2}:\d{2}:\d{2}\.\d+ trace git-lfs: /g;

/** git-lfs's trace of HTTP (lfshttp/verbose.go): a request, the status of its answer or a body. */
const LFS_HTTP_TRACE = /^(\s*\d{2}:\d{2}:\d{2}\.\d+ trace git-lfs: HTTP: )(.*)$/;
const LFS_HTTP_REQUEST = /^[A-Z]+ [a-z][\w+.-]*:\/\/\S+\s*$/;
const LFS_HTTP_STATUS = /^\d{3}\s*$/;
/** The status line of an answer in curl-style verbose output (git-lfs under GIT_CURL_VERBOSE). */
const CURL_RESPONSE_STATUS = /^\s*< HTTP\/[\d.]+ \d{3}/;

/**
 * Where git-lfs trace lines start in `line`, a line that does not start with one, after other text:
 * under GIT_CURL_VERBOSE git-lfs writes a body piece again with no line end, so its next trace line
 * follows on the same line. Text in the piece can look like a trace line too, so a start counts
 * only when `clock` takes its time.
 */
function lfsTraceStarts(line: string, clock: LineClock): number[] {
  const starts: number[] = [];
  LFS_TRACE_PART.lastIndex = 0;
  for (let match = LFS_TRACE_PART.exec(line); match !== null; match = LFS_TRACE_PART.exec(line)) {
    const from = starts.at(-1) ?? 0;
    if (
      match.index > from &&
      line.slice(from, match.index).trim() !== '' &&
      clock.follows(match[0])
    ) {
      starts.push(match.index);
    }
  }
  return starts;
}

/**
 * The time of the last trace line, for cutting a line where a trace line follows other text
 * (lfsTraceStarts): a cut needs a time that goes forward from it (less a little across processes,
 * or back across midnight). Every line that starts like a trace moves it.
 */
class LineClock {
  private last: number | undefined;

  see(text: string): void {
    const time = TRACE_TIME.exec(text);
    if (time !== null) {
      this.last = secondsOf(time);
    }
  }

  follows(text: string): boolean {
    const time = TRACE_TIME.exec(text);
    if (time === null) {
      return false;
    }
    const seconds = secondsOf(time);
    if (this.last !== undefined && !forward(this.last, seconds)) {
      return false;
    }
    this.last = seconds;
    return true;
  }
}

/**
 * Tells the git-lfs trace lines (and its GIT_TRACE_PERFORMANCE timings) that tracing wrote from
 * text that only looks like one, for the lines kept as messages (messageLines; what is hidden does
 * not depend on it): a server's message that git-lfs prints as it is can hold such lines. Tracing
 * writes its first line before git-lfs reports a failure (LFS_OWN_LINE), or near the time of a
 * trace line of Git itself, and its times go forward from there (see `forward`).
 */
class TraceClock {
  private last: number | undefined;
  private reported = false;

  /** `gitTimes`: the times of Git's own trace lines in the text (seconds of the day). */
  constructor(private readonly gitTimes: readonly number[]) {}

  /** Whether a line or part that starts with `text` (a time, then the trace) is a trace. */
  take(text: string): boolean {
    const time = TRACE_TIME.exec(text);
    if (time === null) {
      return false;
    }
    const seconds = secondsOf(time);
    if (
      this.last === undefined
        ? this.reported && !this.gitTimes.some((git) => near(git, seconds))
        : !forward(this.last, seconds)
    ) {
      return false;
    }
    this.last = seconds;
    return true;
  }

  /** A trace line of Git itself, which is a trace whatever its time, and moves the clock. */
  gitTrace(text: string): void {
    const time = TRACE_TIME.exec(text);
    if (time !== null) {
      this.last = secondsOf(time);
      this.reported = false;
    }
  }

  /** A line in which git-lfs reports a failure. */
  sawReport(): void {
    this.reported = true;
  }
}

const TRACE_TIME = /^\s*(\d{2}):(\d{2}):(\d{2})\.(\d+)/;

function secondsOf(time: RegExpExecArray): number {
  return Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]) + Number(`0.${time[4]}`);
}

/** Whether two times of the day are within a minute of each other. */
function near(a: number, b: number): boolean {
  const gap = Math.abs(a - b);
  return Math.min(gap, 24 * 3600 - gap) < 60;
}

/**
 * Whether `next` can follow `last` (seconds of the day) in tracing: less than an hour later (across
 * midnight too), or a little earlier from another process.
 */
function forward(last: number, next: number): boolean {
  const day = 24 * 3600;
  const step = (((next - last) % day) + day) % day;
  return step < 3600 || step > day - 2;
}

/** A trace line of Git itself: a time and the source file that wrote it, or `trace:`. */
const GIT_TRACE_LINE = /^\s*\d{2}:\d{2}:\d{2}\.\d+\s+(?:[\w./-]+\.c:\d*|trace:)/;

interface MaskedPart {
  readonly text: string;
  /** How many characters from the start of `text` are a body. */
  hidden: number;
  /** For a traced body piece, where the piece starts: all of `text` after it is a body. */
  chunkStart?: number;
  /** Whether the part is a trace line (see TraceClock), for messageLines. */
  readonly trace: boolean;
}

interface MaskedLine {
  /** The parts of the line, or `undefined` for a line that has no body and no git-lfs trace. */
  readonly parts: MaskedPart[] | undefined;
  readonly end: string;
  /** Whether the line starts with a trace (see TraceClock); false for a continuation. */
  readonly trace: boolean;
}

/**
 * Where the bodies of the HTTP answers that git-lfs traces (GIT_TRACE, GIT_CURL_VERBOSE,
 * GIT_TRANSFER_TRACE) are. git-lfs writes each piece of a JSON, text, XML or HTML body it reads as
 * `trace git-lfs: HTTP: <piece>` (lfshttp/verbose.go), and a piece can hold line breaks, after
 * which its lines carry no trace prefix; under GIT_CURL_VERBOSE (curl-style `< HTTP/1.1 200` lines)
 * it then writes the piece again as it is, with no line end, so the next trace line can follow it
 * on the same line. A body can carry secrets (the `header` and signed `href` of a batch answer's
 * actions), so every piece is hidden, with the lines it goes on in and the copy. Every line that
 * starts like a trace line is taken for one here, whatever its time. Without that copy, a JSON body
 * goes on while its brackets are open, and any other body up to the next trace line that is not a
 * request or status, either up to a line git-lfs writes of its own (LFS_OWN_LINE); lines like trace
 * lines in it are hidden with it. With the copy, the lines up to the next line that starts with a
 * trace are the rest of the piece and its copy, and when they cannot be told from text that
 * follows them, all of them are taken for the body.
 */
function lfsBodyMask(lines: readonly ClassifiedLine[]): MaskedLine[] {
  const gitTimes: number[] = [];
  for (const { line, kind } of lines) {
    const time = TRACE_TIME.exec(line);
    if (time !== null && (kind === 'echo' || (kind === 'trace' && GIT_TRACE_LINE.test(line)))) {
      gitTimes.push(secondsOf(time));
    }
  }
  const clock = new TraceClock(gitTimes);
  const lineClock = new LineClock();
  const masked: MaskedLine[] = lines.map(({ line, kind }) => {
    const end = LINE_END.exec(line)?.[0] ?? '';
    const body = line.slice(0, line.length - end.length);
    let trace = false;
    if (kind === 'echo' || (kind === 'trace' && GIT_TRACE_LINE.test(body))) {
      clock.gitTrace(body);
      trace = true;
    } else if (kind === 'trace') {
      trace = clock.take(body);
    } else if (kind === 'message' && LFS_OWN_LINE.test(body)) {
      clock.sawReport();
    }
    if (kind === 'echo' || kind === 'trace') {
      lineClock.see(body);
    }
    if (kind === 'continuation' || kind === 'echo' || !line.includes(' trace git-lfs: ')) {
      // An untimed line can still be a body: it gets its parts below when it is one.
      return { parts: undefined, end, trace };
    }
    if (kind === 'trace') {
      // A line that starts with a trace is that trace to its end: a piece can hold text like one.
      return { parts: [{ text: body, hidden: 0, trace }], end, trace };
    }
    const cuts = [0, ...lfsTraceStarts(body, lineClock), body.length];
    const parts = cuts.slice(0, -1).map((from, at) => {
      const text = body.slice(from, cuts[at + 1]);
      return { text, hidden: 0, trace: at > 0 && clock.take(text) };
    });
    return { parts, end, trace };
  });
  // A body starts only at a piece git-lfs traces, so without a git-lfs trace there is none (a
  // long message, such as a hook's report, is not walked again).
  if (masked.every((entry) => entry.parts === undefined)) {
    return masked;
  }
  // Every part in order, with the line it is in (a line without git-lfs trace is one part).
  // `lineStart`: the part starts a line that starts with a trace; `cut`: a trace line that follows
  // other text on its line; `blank`: the stand-in for an echo or its continuation.
  interface FlatPart {
    readonly line: number;
    readonly part: MaskedPart;
    readonly timed: boolean;
    readonly lineStart: boolean;
    readonly cut: boolean;
    readonly blank: boolean;
  }
  const flat: FlatPart[] = [];
  masked.forEach((entry, index) => {
    const classified = lines[index] as ClassifiedLine;
    if (
      entry.parts === undefined &&
      (classified.kind === 'continuation' || classified.kind === 'echo')
    ) {
      flat.push({
        line: index,
        part: { text: '', hidden: 0, trace: true },
        timed: true,
        lineStart: true,
        cut: false,
        blank: true,
      });
      return;
    }
    const parts = entry.parts ?? [
      {
        text: classified.line.slice(0, classified.line.length - entry.end.length),
        hidden: 0,
        trace: entry.trace,
      },
    ];
    parts.forEach((part, at) => {
      const lineStart = at === 0 && classified.kind === 'trace';
      flat.push({
        line: index,
        part,
        timed: lineStart || at > 0,
        lineStart,
        cut: at > 0,
        blank: false,
      });
    });
  });
  let verbose = false;
  let body: JsonScan | undefined;
  const touched = new Map<number, MaskedPart>();
  const hide = (entry: FlatPart, length: number): void => {
    entry.part.hidden = length;
    if (!entry.blank) {
      touched.set(entry.line, entry.part);
    }
  };
  for (let index = 0; index < flat.length; index++) {
    const { part, timed } = flat[index] as FlatPart;
    if (!timed) {
      if (CURL_RESPONSE_STATUS.test(part.text)) {
        verbose = true;
      }
      continue;
    }
    const http = LFS_HTTP_TRACE.exec(part.text);
    if (http === null) {
      continue;
    }
    const content = http[2] ?? '';
    if (LFS_HTTP_REQUEST.test(content)) {
      verbose = false;
      body = undefined;
      continue;
    }
    if (LFS_HTTP_STATUS.test(content)) {
      body = new JsonScan();
      continue;
    }
    part.chunkStart = (http[1] ?? '').length;
    body ??= new JsonScan();
    body.add(content);
    if (verbose) {
      // The parts up to the next line that starts with a trace: the rest of the piece and its
      // copy, and what follows the copy (a trace line cut from it, or more text).
      let last = index;
      while (last + 1 < flat.length && !(flat[last + 1] as FlatPart).lineStart) {
        last++;
      }
      const following = flat.slice(index + 1, last + 1);
      let text = '';
      const starts: number[] = [];
      const cuts = new Set<number>();
      following.forEach((entry, at) => {
        if (at > 0 && !entry.cut) {
          text += '\n';
        }
        if (entry.cut) {
          cuts.add(text.length);
        }
        starts.push(text.length);
        text += entry.part.text;
      });
      const hidden = copiedPiece(content, text, cuts, body.complete);
      let resume = last;
      for (const [at, entry] of following.entries()) {
        const from = starts[at] as number;
        if (from + entry.part.text.length <= hidden) {
          hide(entry, entry.part.text.length);
        } else if (from < hidden) {
          hide(entry, hidden - from);
        } else {
          resume = index + at;
          break;
        }
      }
      index = resume;
      continue;
    }
    let next = index + 1;
    for (; next < flat.length; next++) {
      const entry = flat[next] as FlatPart;
      if (body.complete || LFS_OWN_LINE.test(entry.part.text)) {
        break;
      }
      if (entry.timed) {
        const traced = LFS_HTTP_TRACE.exec(entry.part.text)?.[2];
        const piece =
          traced !== undefined && !LFS_HTTP_REQUEST.test(traced) && !LFS_HTTP_STATUS.test(traced);
        // The next piece; after a body that is not JSON, the next trace of a request or status.
        if (piece || (!body.json && traced !== undefined)) {
          break;
        }
        // Otherwise a line like a trace line in a body that goes on: it is hidden with it.
      }
      body.add(`\n${entry.part.text}`);
      hide(entry, entry.part.text.length);
    }
    index = next - 1;
  }
  // A line without git-lfs trace whose text is a body gets its one part.
  for (const [index, part] of touched) {
    const entry = masked[index] as MaskedLine;
    if (entry.parts === undefined) {
      masked[index] = { parts: [part], end: entry.end, trace: entry.trace };
    }
  }
  return masked;
}

/**
 * How many characters of `text` git-lfs wrote for a piece whose first line is `first`, under
 * GIT_CURL_VERBOSE: the rest of the piece, a line break, and the whole piece again
 * (`<rest>\n<first>\n<rest>`), or only `first` again for a piece without line breaks, followed by
 * nothing, by a trace line cut from it (`cuts`: where those start), or by more text only when the
 * piece `closes` its JSON body. The longest such run, and all of `text` when none fits.
 */
function copiedPiece(
  first: string,
  text: string,
  cuts: ReadonlySet<number>,
  closes: boolean,
): number {
  // The longest decomposition: the body can repeat its first line inside, and a shorter one would
  // end the hidden run in the middle of the body.
  for (
    let at = text.lastIndexOf(`\n${first}\n`);
    at !== -1;
    at = at === 0 ? -1 : text.lastIndexOf(`\n${first}\n`, at - 1)
  ) {
    const rest = text.slice(0, at);
    const copyStart = at + first.length + 2;
    if (text.startsWith(rest, copyStart)) {
      return copyStart + rest.length;
    }
  }
  // A piece without line breaks: copied with git-lfs's next trace line after it, or, when it
  // closes its JSON body, with its next line (`{"message":"..."}Locking a.bin failed: ...`).
  if (
    text.startsWith(first) &&
    (text.length === first.length || cuts.has(first.length) || (closes && first !== ''))
  ) {
    return first.length;
  }
  return text.length;
}

/**
 * A line git-lfs writes of its own after a body it traced, which ends the body: the reason a
 * request failed (`batch response: ...`, `Locking <path> failed: ...` or, before git-lfs 3,
 * `Lock failed: ...`, `unable to get lock ID: ...`), its log note and its progress.
 */
const LFS_OWN_LINE =
  /^(?:batch response: |Locking .* failed: |Lock failed: |unable to get lock (?:ID|id): |Errors logged to |Use `git lfs logs last`|(?:Uploading|Downloading) LFS objects: |Fatal error: |error: |fatal: |LFS: )/;

/**
 * Whether a traced body is whole, read as its pieces come: a JSON object or array whose brackets
 * are all closed. Any other body is taken to go on (up to the next trace line or LFS_OWN_LINE).
 * Each character is read once, so a body of many lines costs its length.
 */
class JsonScan {
  /** `true` for a JSON object or array, `false` for any other body, `undefined` before text. */
  json: boolean | undefined;
  complete = false;
  private depth = 0;
  private quoted = false;
  private escaped = false;

  add(text: string): void {
    for (let index = 0; index < text.length && !this.complete; index++) {
      const char = text[index] as string;
      if (this.json === undefined) {
        if (/\s/.test(char)) {
          continue;
        }
        this.json = char === '{' || char === '[';
      }
      if (!this.json) {
        return;
      }
      if (this.quoted) {
        if (this.escaped) {
          this.escaped = false;
        } else if (char === '\\') {
          this.escaped = true;
        } else if (char === '"') {
          this.quoted = false;
        }
      } else if (char === '"') {
        this.quoted = true;
      } else if (char === '{' || char === '[') {
        this.depth++;
      } else if (char === '}' || char === ']') {
        this.depth--;
        this.complete = this.depth === 0;
      }
    }
  }
}

/**
 * Return Git's standard output with URL user information and queries replaced word by word, and
 * the rest of a line after an `extraHeader` mention (`git config --list`, `remote -v`), for the
 * `stdout` of an audit `end` event, which callers write to logs, and the values of secret config
 * keys (see CONFIG_ENTRY). Only the lines with `://` or `extraheader` go through the
 * line redaction: the header lines it also hides (`> Authorization: ...`) are lines of Git's
 * trace output on stderr, and on stdout such a line is content, such as a quoted commit message.
 * Text with neither marker nor secret key is returned as it is, without a pass over it.
 */
export function redactStdout(text: string): string {
  const keyed = SECRET_CONFIG_KEYS.test(text)
    ? text.replace(
        text.includes('\0') ? CONFIG_ENTRY_NUL : CONFIG_ENTRY,
        (entry: string, before: string, key: string, separator: string) =>
          isSecretConfigKey(key) ? `${before}${key}${separator}${REDACTED}` : entry,
      )
    : text;
  // Only the lines with a URL or an `extraHeader` mention can change: each is found by a search
  // and redacted alone, so a large output with a few URLs is not split into lines (the header
  // patterns of curl traces and credential warnings belong to stderr, not to stdout).
  let result = '';
  let done = 0;
  STDOUT_MARKER.lastIndex = 0;
  for (let match = STDOUT_MARKER.exec(keyed); match !== null; match = STDOUT_MARKER.exec(keyed)) {
    const start = keyed.lastIndexOf('\n', match.index) + 1;
    const newline = keyed.indexOf('\n', match.index);
    const end = newline === -1 ? keyed.length : newline + 1;
    result += keyed.slice(done, start) + redactLine(keyed.slice(start, end), false);
    done = end;
    STDOUT_MARKER.lastIndex = end;
  }
  return done === 0 ? keyed : result + keyed.slice(done);
}

/** What marks a line of stdout that redaction can change: a URL's `://`, an `extraheader`. */
const STDOUT_MARKER = /:\/\/|extraheader/gi;

/** A config key whose value is a secret: an `extraHeader`, a credential helper, an SMTP password. */
const SECRET_CONFIG_KEYS = /extraheader|\.smtppass|credential\.|imap\.|sshcommand|gitproxy|proxy/i;

/**
 * A config entry as `git config` prints it: `<key>=<value>` (`--list`) or `<key> <value>`
 * (`--get-regexp`), at the start of a line, after the scope and origin that `--show-scope` and
 * `--show-origin` print before it with a tab each (`local`, `file:<path>`; Git quotes a path with
 * a tab), so a tab inside a value is not taken for one. Group 1 is what precedes the key, group 2 the
 * key, group 3 the separator; the value runs to the line end and keeps the CR of a CRLF line end,
 * while a CR inside the value is part of it. A subsection may hold spaces
 * (`credential.foo bar.helper`), so the key is a section, an optional subsection without `=`, and a
 * variable name before the separator. A subsection with `=` in it cannot be told from a value;
 * listsSecretConfig hides such a listing whole.
 */
const CONFIG_ENTRY =
  /^((?:(?:system|global|local|worktree|command|unknown)\t)?(?:(?:file|blob|standard input|command line):[^\t\n\0]*\t)?)([A-Za-z0-9-]+(?:\.[^\n\0=]*)?\.[A-Za-z0-9-]+)([= ])(?:[^\r\n\0]|\r(?!\n))*/gm;

/**
 * Whether `text`, the output of `git config` without `-z`, lists a secret config entry. Git prints
 * a line feed inside a value as it is there, so where such a value ends cannot be told.
 */
export function listsSecretConfig(text: string): boolean {
  if (!SECRET_CONFIG_KEYS.test(text)) {
    return false;
  }
  // Each line is checked for a secret key's words, wherever they stand: a key's subsection may
  // hold spaces and `=`, so the key cannot always be told from its value, and hiding a listing
  // that only mentions such a word costs less than leaking one.
  for (const line of text.toLowerCase().split('\n')) {
    if (line.includes('extraheader') || line.includes('.smtppass') || SECRET_KEY_WORDS.test(line)) {
      return true;
    }
    const credential = line.indexOf('credential.');
    if (credential !== -1 && line.indexOf('.helper', credential) !== -1) {
      return true;
    }
  }
  return false;
}

/**
 * The same entry in `-z` output (`<key><LF><value><NUL>`, with `--show-origin` and `--show-scope`
 * as entries of their own before it), whose value may hold line feeds: it runs to the NUL. The key
 * runs to the line feed, spaces and `=` of a subsection included.
 */
const CONFIG_ENTRY_NUL = /(^|\0)([^\n\0]+)(\n)[^\0]*/g;

/** The keys of SECRET_ASSIGNMENT where they stand in a line of `git config` output. */
// A subsection may hold `=` and spaces, so the words count wherever they stand in the line.
const SECRET_KEY_WORDS = /(?:imap\.(?:pass|tunnel)|core\.(?:sshcommand|gitproxy)|\.proxy)[= ]/;

/**
 * Whether a config key holds a secret: an `extraHeader` (`http.<url>.extraHeader`), an SMTP or
 * IMAP password, a credential helper (`credential.helper`, `credential.<url>.helper`), or a
 * command or address that can carry one: `core.sshCommand` (`sshpass -p <password> ssh`),
 * `core.gitProxy`, `imap.tunnel`, and a proxy (`http[.<url>].proxy`, `remote.<name>.proxy`),
 * whose user information Git takes without a scheme too (`user:password@proxy`).
 */
function isSecretConfigKey(key: string): boolean {
  const lower = key.toLowerCase();
  if (
    lower.endsWith('extraheader') ||
    lower.endsWith('.smtppass') ||
    /^(?:imap\.(?:pass|tunnel)|core\.(?:sshcommand|gitproxy)|(?:http|remote)\..*\.proxy|http\.proxy)$/.test(
      lower,
    )
  ) {
    return true;
  }
  const credential = lower.indexOf('credential.');
  return (
    lower.endsWith('helper') &&
    credential !== -1 &&
    credential + 'credential.'.length <= lower.length - 'helper'.length
  );
}

/**
 * The lines of `text` that are neither trace lines nor the continuation of a command line a trace
 * line echoes, without their line ends: the lines Git wrote as messages.
 */
export function messageLines(text: string): string[] {
  const classified = classifyLines(text);
  const mask = lfsBodyMask(classified);
  // What is left of each line once bodies are cut out: its messages and trace parts, in order.
  // `glued` marks a part that a git-lfs trace line follows on the same line.
  const entries: { text: string; trace: boolean; glued: boolean; afterLfsTrace: boolean }[] = [];
  let afterLfsTrace = false;
  const add = (part: string, trace: boolean, glued: boolean): void => {
    if (!trace && LFS_OWN_LINE.test(part)) {
      // git-lfs's own report of the failure ends what a traced error can go on with.
      afterLfsTrace = false;
    }
    entries.push({ text: part, trace, glued, afterLfsTrace: !trace && afterLfsTrace });
    if (trace) {
      afterLfsTrace = LFS_TRACE_START.test(part) && !LFS_HTTP_TRACE.test(part);
    }
  };
  classified.forEach(({ line, kind }, index) => {
    const { parts, trace } = mask[index] as MaskedLine;
    if (parts === undefined) {
      if (kind !== 'continuation') {
        // A line that only looks like a git-lfs trace (see TraceClock) is a message.
        add(line.replace(LINE_END, ''), kind === 'echo' || (kind === 'trace' && trace), false);
      }
      return;
    }
    parts.forEach((part, at) => {
      if (part.chunkStart !== undefined) {
        add(part.text.slice(0, part.chunkStart), true, false);
        return;
      }
      if (part.hidden === part.text.length) {
        return;
      }
      const rest = part.text.slice(part.hidden);
      add(rest, (part.hidden === 0 && part.trace) || TRACE_ECHO.test(rest), at < parts.length - 1);
    });
  });
  const verbose = curlVerboseEntries(entries);
  const kept: (typeof entries)[number][] = [];
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index] as (typeof entries)[number];
    if (entry.trace || verbose[index]) {
      continue;
    }
    kept.push(entry);
  }
  // git-lfs traces some errors before it prints them, and a traced error with line breaks goes on
  // in lines without the trace prefix (`trace git-lfs: api error: ...` then `credential fill
  // errors:`): such lines are left out when the same lines follow later.
  const lines = kept.map(({ text: line }) => line);
  // Built for the first such line only: most failures have none.
  let later: ReadonlyMap<string, readonly number[]> | undefined;
  const result: string[] = [];
  // The last line of the run of such lines that holds `index`, found once per run.
  let end = -1;
  for (let index = 0; index < kept.length; index++) {
    if ((kept[index] as (typeof kept)[number]).afterLfsTrace) {
      if (end < index) {
        end = index;
        while (end + 1 < kept.length && (kept[end + 1] as (typeof kept)[number]).afterLfsTrace) {
          end++;
        }
      }
      // The longest first lines of the run that follow again later.
      later ??= linePositions(lines);
      const length = repeatedLength(lines, later, index, end + 1 - index);
      if (lines.slice(index, index + length).some((line) => line.trim() !== '')) {
        index += length - 1;
        continue;
      }
    }
    result.push(lines[index] as string);
  }
  return result;
}

/**
 * Which entries are lines of libcurl-style verbose output (CURL_VERBOSE_LINE and the empty `> `),
 * as opposed to a message that holds such lines: a run of them starts with the request line after
 * git-lfs's trace of the same request (`HTTP: POST <url>`, then `> POST <path> HTTP/1.1`), or with
 * the status line after its trace of the same status (`HTTP: 500`, then `< HTTP/1.1 500 ...`), with
 * only trace lines and verbose output between them (the trace lines of other transfers), each trace
 * starting one run; a run goes on while such lines follow (empty lines between them do not end it).
 */
function curlVerboseEntries(
  entries: readonly { text: string; trace: boolean; glued: boolean }[],
): boolean[] {
  const verbose: boolean[] = [];
  // git-lfs's traces of requests and statuses (`POST <url>`, `500`) whose verbose lines have not
  // come yet, since the last message: transfers run in parallel workers, whose trace lines come
  // between a trace and its verbose lines.
  let pending: string[] = [];
  let previous = -1;
  entries.forEach((entry, index) => {
    const { text } = entry;
    verbose[index] = false;
    if (text.trim() === '') {
      return;
    }
    const before = entries[previous];
    if (
      verbose[previous] &&
      CURL_VERBOSE_END_OF_REQUEST.test(before?.text ?? '') &&
      !entry.trace &&
      (entry.glued || CURL_RESPONSE_STATUS.test(nextText(entries, index)))
    ) {
      // The body of the request, which libcurl-style verbose output writes after the empty `> `
      // line with no line end of its own (git-lfs under GIT_CURL_VERBOSE): the trace line of the
      // answer follows it on its line, or the answer's status line comes next.
      verbose[index] = true;
    } else if (CURL_VERBOSE_LINE.test(text) || CURL_VERBOSE_END_OF_REQUEST.test(text)) {
      const request = /^\s*> ([A-Z]+) \S+ HTTP\/[\d.]+\s*$/.exec(text);
      const status = /^\s*< HTTP\/[\d.]+ (\d{3})/.exec(text);
      let at = pending.length - 1;
      while (
        at >= 0 &&
        !(
          (request !== null && (pending[at] as string).startsWith(`${request[1]} `)) ||
          (status !== null && pending[at] === status[1])
        )
      ) {
        at--;
      }
      if (at >= 0) {
        pending.splice(at, 1);
        verbose[index] = true;
      } else {
        verbose[index] = verbose[previous] === true;
      }
    }
    if (entry.trace) {
      const traced = LFS_HTTP_TRACE.exec(text)?.[2]?.trim();
      if (traced !== undefined) {
        pending.push(traced);
      }
    } else if (!verbose[index]) {
      pending = [];
    }
    previous = index;
  });
  return verbose;
}

/** The text of the next entry after `index` that is not empty. */
function nextText(entries: readonly { text: string }[], index: number): string {
  for (let next = index + 1; next < entries.length; next++) {
    const { text } = entries[next] as { text: string };
    if (text.trim() !== '') {
      return text;
    }
  }
  return '';
}

/** Where each line of `lines` stands, in order. */
function linePositions(lines: readonly string[]): Map<string, number[]> {
  const positions = new Map<string, number[]>();
  lines.forEach((line, index) => {
    const list = positions.get(line);
    if (list === undefined) {
      positions.set(line, [index]);
    } else {
      list.push(index);
    }
  });
  return positions;
}

/**
 * The longest run of lines compared for a traced error git-lfs prints again, and the most later
 * positions of its first line tried.
 */
const MAX_REPEATED_LINES = 200;
const MAX_REPEAT_POSITIONS = 200;

/**
 * How many of the first `limit` lines from `start` (at most MAX_REPEATED_LINES) follow again, in
 * the same order, at a later position at or after their own end. Only the first
 * MAX_REPEAT_POSITIONS positions where the first line stands again are tried, and the search stops
 * at the longest possible length, so each start costs a bounded number of comparisons.
 */
function repeatedLength(
  lines: readonly string[],
  positions: ReadonlyMap<string, readonly number[]>,
  start: number,
  limit: number,
): number {
  const most = Math.min(limit, MAX_REPEATED_LINES);
  const list = positions.get(lines[start] as string) ?? [];
  // The first position after `start` (the list is in order).
  let low = 0;
  let high = list.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((list[middle] as number) <= start) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  let best = 0;
  for (let next = low; next < Math.min(list.length, low + MAX_REPEAT_POSITIONS); next++) {
    const at = list[next] as number;
    // A repeat at `at` can be at most `at - start` lines long, not to overlap the lines it repeats.
    const reach = Math.min(most, at - start, lines.length - at);
    if (reach <= best) {
      continue;
    }
    let length = 1;
    while (length < reach && lines[start + length] === lines[at + length]) {
      length++;
    }
    best = Math.max(best, length);
    if (best === most) {
      break;
    }
  }
  return best;
}

/** The start of a git-lfs trace line. */
const LFS_TRACE_START = /^\s*\d{2}:\d{2}:\d{2}\.\d+ trace git-lfs: /;

/**
 * A header or status line of libcurl-style verbose output (`> POST /x HTTP/1.1`, `> Host: ...`,
 * `< HTTP/1.1 500 ...`, `< Content-Type: ...`, and the empty `< ` after the answer's headers), which
 * git-lfs writes under GIT_CURL_VERBOSE and older Git under GIT_CURL_VERBOSE: trace output, not a
 * message.
 */
const CURL_VERBOSE_LINE =
  /^\s*(?:> (?:[A-Z]+ \S+ HTTP\/[\d.]+|[!#$%&'*+.^`|~\w-]+:.*)|< (?:HTTP\/[\d.]+ \d{3}.*|[!#$%&'*+.^`|~\w-]+:.*)?|<)\s*$/;

/** The empty `> ` line that ends the request headers of libcurl-style verbose output. */
const CURL_VERBOSE_END_OF_REQUEST = /^\s*>\s*$/;

/** The line end of a line: `\n`, `\r\n`, or a lone `\r` as progress output uses. */
const LINE_END = /\r?\n$|\r$/;

interface ClassifiedLine {
  /** The line with its line end (`\n`, `\r\n` or a lone `\r`, as progress output uses). */
  readonly line: string;
  readonly kind: 'echo' | 'trace' | 'continuation' | 'message';
  /** For an echo, the length of the part before the echoed command line. */
  readonly prefix: number;
}

function classifyLines(text: string): ClassifiedLine[] {
  const lines = text.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g) ?? [];
  // After an echo whose quote does not close on its line, the following lines belong to the same
  // echo until the quote closes, whatever they hold.
  let quoted = false;
  return lines.map((line): ClassifiedLine => {
    const body = line.replace(LINE_END, '');
    if (quoted) {
      quoted = endsQuoted(body, true);
      return { line, kind: 'continuation', prefix: 0 };
    }
    const echo = TRACE_ECHO.exec(body);
    if (echo) {
      // Only a timed echo continues on the next lines: an untimed one may be any program's text.
      quoted = TIMED.test(body) && endsQuoted(body.slice(echo[0].length), false);
      return { line, kind: 'echo', prefix: echo[0].length };
    }
    return { line, kind: TRACE_LINE.test(body) ? 'trace' : 'message', prefix: 0 };
  });
}

/**
 * Whether a single quote is still open at the end of `text` (quoted the way Git quotes a trace:
 * single quotes, a backslash escaping one character outside them), starting inside one if `quoted`.
 */
function endsQuoted(text: string, quoted: boolean): boolean {
  let open = quoted;
  let escaped = false;
  for (const char of text) {
    if (escaped) {
      escaped = false;
    } else if (char === "'") {
      open = !open;
    } else if (char === '\\' && !open) {
      escaped = true;
    }
  }
  return open;
}

/** A line with URL user information and header values replaced by `***`. */
function redactLine(line: string, stderrHeaders = true): string {
  const end = LINE_END.exec(line)?.[0] ?? '';
  const body = line.slice(0, line.length - end.length);
  // curl's header lines and Git's credential warnings are stderr's; on stdout such a line is
  // content, where only an `extraHeader` mention hides the rest.
  const header = [
    EXTRA_HEADER_VALUE.exec(body),
    stderrHeaders ? CURL_HEADER.exec(body) : null,
    stderrHeaders ? AUTH_CHALLENGE.exec(body) : null,
    stderrHeaders ? CURL_FOLDED_HEADER.exec(body) : null,
    stderrHeaders ? INVALID_CREDENTIAL_LINE.exec(body) : null,
  ]
    .filter((match) => match !== null)
    .sort((a, b) => a.index - b.index)[0];
  const kept = header ? body.slice(0, header.index + header[0].length) : body;
  const redacted = kept.replace(/\S+/g, (word) => redactUrlUserinfo(word));
  return `${redacted}${header ? REDACTED : ''}${end}`;
}

/** A GIT_TRACE2_EVENT line (a JSON object per line) with a command line in `argv`. */
const TRACE2_EVENT = /^\s*\{"event":"[^"]*".*"argv":/;

/**
 * A GIT_TRACE2_EVENT line with its `argv` cut to the program and its command by the rule of a
 * trace echo (see redactTraceEcho), the rest one `***`; the other fields (ids, times, the
 * source file) are kept.
 * A line that does not parse as JSON is one `***`.
 */
function redactTraceEvent(line: string): string {
  const end = LINE_END.exec(line)?.[0] ?? '';
  let event: unknown;
  try {
    event = JSON.parse(line.slice(0, line.length - end.length));
  } catch {
    return `${REDACTED}${end}`;
  }
  if (
    typeof event !== 'object' ||
    event === null ||
    !Array.isArray((event as { argv?: unknown }).argv)
  ) {
    return `${REDACTED}${end}`;
  }
  const { argv, ...rest } = event as { argv: unknown[] };
  const words = argv.map(String);
  const kept = keptEchoWords(words).map(redactUrlUserinfo);
  return `${JSON.stringify({ ...rest, argv: words.length > kept.length ? [...kept, REDACTED] : kept })}${end}`;
}

/**
 * The words of an echoed command line that a trace keeps: the program and, after `git` itself, its
 * command, up to the first word with white space, a quote or `=`, or an option after the program.
 */
function keptEchoWords(words: readonly string[]): string[] {
  const kept: string[] = [];
  // The command word follows only `git` itself: after `git-<name>` (an alias or an external
  // command) or another program, the second word is already an argument.
  const count = GIT_PROGRAM.test(words[0] ?? '') ? 2 : 1;
  for (const word of words.slice(0, count)) {
    if (/[\s'"=]/.test(word) || (kept.length > 0 && word.startsWith('-'))) {
      break;
    }
    kept.push(word);
  }
  return kept;
}

/**
 * The part of a trace line after its label, with every word after the program and its command
 * replaced by one `***`. A word with white space, a quote or `=` in it (a shell command Git quotes
 * as one word, an assignment) is not kept either. Undefined when a quote does not close.
 */
function redactTraceEcho(echo: string): string | undefined {
  const words = splitQuoted(echo);
  if (words === undefined) {
    return undefined;
  }
  const kept = keptEchoWords(words);
  const shown = kept.map((word) => quoteWord(redactUrlUserinfo(word)));
  return words.length > kept.length ? [...shown, REDACTED].join(' ') : shown.join(' ');
}

/**
 * The start of a trace line: a time (GIT_TRACE, GIT_TRACE2 and its relatives) and the source file
 * that wrote it, or `trace:`; or git-lfs's trace (`trace git-lfs: `) and its GIT_TRACE_PERFORMANCE
 * timings (`performance <step>: <seconds> s`).
 */
const TRACE_LINE =
  /^\s*\d{2}:\d{2}:\d{2}\.\d+\s+(?:[\w./-]+\.c:\d*|trace:|trace git-lfs: |performance [^:\n]+: [\d.]+ s\s*$)/;

/**
 * The start of a trace line that echoes a command line, up to the command line: a GIT_TRACE label
 * (`trace: built-in: `, `exec: `, `run_command: `, `alias expansion: <name> => `), a GIT_TRACE_PERFORMANCE `git command: `, or a
 * GIT_TRACE2 `start` / `child_start[N]` / `exec[N]` / alias event, with or without the time
 * (`GIT_TRACE2_BRIEF`); an untimed `start` only of a Git program. A GIT_TRACE2_PERF `start`,
 * `child_start`, `exec` or `alias` row echoes its command line in the last column, after eight
 * `|`-separated columns (the time and file are left out with GIT_TRACE2_PERF_BRIEF).
 */
const TRACE_ECHO =
  /^\s*(?:(?:\d{2}:\d{2}:\d{2}\.\d+\s+)?(?:[\w./-]+\.c:\d*\s+)?(?:\|\s*)?d\d+\s*\|[^|\n]*\|\s*(?:start|child_start|exec|alias)\s*\|(?:[^|\n]*\|){4} ?|\d{2}:\d{2}:\d{2}\.\d+\s+(?:[\w./-]+\.c:\d*\s+)?(?:trace: (?:(?:built-in|exec|run_command|start_command): |alias expansion: \S+ => )|performance: [\d.]+ s: git command: |(?:start|(?:child_start|exec)\[\d+\]|alias \S+ ->) )|start (?=(?:'[^']*|\S*)[gG][iI][tT](?:\.[eE][xX][eE])?'? )|(?:child_start|exec)\[\d+\] |alias \S+ -> )/;

/** A line that starts with a trace time. */
const TIMED = /^\s*\d{2}:\d{2}:\d{2}\.\d+\s/;

/** `git` itself, by name or path, as the first word of an echoed command line. */
const GIT_PROGRAM = /(?:^|[\\/])git(?:\.exe)?$/i;

/** The request line that libcurl's verbose output prints before the request headers. */
const CURL_REQUEST_LINE = /^\s*> [A-Z]+ \S+ HTTP\/[\d.]+\s*$/;

/** The query of a request line's target that is a path (`> GET /r?token=... HTTP/1.1`). */
const REQUEST_TARGET_QUERY = /^(\s*> [A-Z]+ \/[^\s?]*)\?\S*( HTTP\/)/;

/** A header line, up to its value (`Authorization: `), as libcurl prints it after the request line. */
const BARE_HEADER = /^[!#$%&'*+.^`|~\w-]+:\s*/;

/** A header value that libcurl prints folded onto the next line, after white space. */
const FOLDED_HEADER = /^[ \t]+\S/;

/**
 * A redirect's target whose query can carry a token: `< Location: ` (GIT_CURL_VERBOSE) or
 * `<= Recv header: Location: ` (GIT_TRACE_CURL), up to the query of a relative URL; an absolute one
 * goes through the URL rules.
 */
const LOCATION_QUERY = /^(\s*(?:<|(?:.*\s)?<= Recv header:) location:\s*[^\s?]*)\?\S*/i;

/**
 * A header that curl tracing prints with its value: `Send header: <name>: ` under GIT_TRACE_CURL,
 * a request header line (`> <name>: `) that curl prints under GIT_CURL_VERBOSE, or the
 * `[HTTP/2] [<stream>] [<name>: ` info line of an HTTP/2 or HTTP/3 request; and a cookie the
 * server sets (`Recv header: Set-Cookie:`, `< Set-Cookie:`, `== Info: Added cookie `, and
 * `* Added cookie ` from libcurl's own verbose output, which also starts the HTTP/2 info line with
 * `* ` in place of `== Info: `; a pseudo-header such as `:path` counts too).
 */
const CURL_HEADER =
  /Send header:|Recv header: Set-Cookie:|^\s*> [\w-]+:|^\s*< Set-Cookie:|^\s*\*\s+(?:Added|Replaced) cookie |(?:== Info: |^\s*\* )(?:(?:\[HTTP\/[23]\] \[\d+\]|h2(?:h3)?) \[:?[\w-]+:|(?:Added|Replaced) cookie )/i;

/**
 * A challenge that can carry a token, in a `WWW-Authenticate:` or `Proxy-Authenticate:` header
 * that curl tracing prints (`< ` under GIT_CURL_VERBOSE of older Git, `<= Recv header: ` in the
 * trace format of newer Git): the rest of the line after the first scheme other than Basic, Digest
 * and Bearer (NTLM, Negotiate, Kerberos, Mutual, SCRAM-SHA-256, ...) that something other than
 * a comma follows (a token68 never starts with one; ` , ` after a scheme starts the next challenge),
 * wherever it stands in the header (RFC 9110 lets one header list several challenges). A scheme is
 * a token after the colon, a comma or a space that `=` does not follow (that is an
 * auth-param); a quoted string is skipped. Basic, Digest and Bearer carry no secret: their
 * parameters (realm, nonce, error) are given to anyone before authentication.
 */
const AUTH_CHALLENGE =
  /(?:^\s*<|Recv header:) (?:WWW|Proxy)-Authenticate(?:[^"]|"(?:[^"\\]|\\.)*")*?[\s,:](?!(?:Basic|Digest|Bearer)(?![\w!#$%&'*+.^`|~-]))[\w!#$%&'*+.^`|~-]+[ \t]+(?=[^\s=,])/i;

/**
 * The continuation of a folded header line (obs-fold), which curl prints as its own line: `< `
 * or `<= Recv header: ` followed by more white space. It may continue a challenge, so it is hidden.
 */
const CURL_FOLDED_HEADER = /(?:^\s*< |Recv header: )[ \t]+(?=\S)/;

/**
 * Split a command line that Git quoted for a trace (words separated by spaces, single-quoted
 * where needed, `'\\''` for a quote inside), or return undefined when it does not split.
 */
function splitQuoted(text: string): string[] | undefined {
  const words: string[] = [];
  let word = '';
  let inWord = false;
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i] as string;
    if (quoted) {
      if (char === "'") {
        quoted = false;
      } else {
        word += char;
      }
    } else if (char === "'") {
      quoted = true;
      inWord = true;
    } else if (char === '\\' && i + 1 < text.length) {
      i += 1;
      word += text[i];
      inWord = true;
    } else if (char === ' ' || char === '\t') {
      if (inWord) {
        words.push(word);
        word = '';
        inWord = false;
      }
    } else {
      word += char;
      inWord = true;
    }
  }
  if (quoted) {
    return undefined;
  }
  if (inWord) {
    words.push(word);
  }
  return words;
}

/** A word as a trace shows it: single-quoted unless it holds only plain characters. */
function quoteWord(word: string): string {
  return /^[A-Za-z0-9_/.,:=@+%*-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`;
}

/**
 * credential.c quotes what a helper printed when it cannot read it: a line that is not
 * `<key>=<value>` (a helper that prints a bare token or `password: <token>`), and a `url=` value
 * without a scheme or that does not parse (`tok:secret@host`).
 */
const INVALID_CREDENTIAL_LINE =
  /(?:invalid credential line|url has no scheme|credential url cannot be parsed): /i;

/** An `extraHeader` key followed by its value (`=value`, ` value`, `: value`). */
const EXTRA_HEADER_VALUE = /extraheader(?=[=:\s]\s*\S)/i;

/** Return `word` with URL user information and `http.extraHeader` values replaced by `***`. */
export function redactArgvWord(word: string): string {
  const redacted = redactHeaderAssignment(word);
  // A header assignment and URL user information in one word: either can sit inside the other
  // (a password that holds `http.extraheader=`), so the whole word is hidden.
  if (redacted !== word && redactUrlUserinfo(word) !== word) {
    return REDACTED;
  }
  // `credential.<url>.<name>=<value>` (as a credential plan adds with `-c`) with an `@` after a
  // URL: a user name, a password or a helper path can each hold the `@`, and no rule tells them
  // apart reliably, so everything after `credential.` is hidden.
  const credential = CREDENTIAL_PREFIX.exec(redacted);
  if (credential !== null) {
    const url = redactUrlUserinfo(redacted);
    if (url !== redacted) {
      return `${credential[0]}${REDACTED}`;
    }
    // An inline helper (`credential.helper=!<shell script>`) can hold the password it prints.
    const inlineHelper = INLINE_HELPER.exec(redacted);
    return inlineHelper === null ? redacted : `${inlineHelper[0]}${REDACTED}`;
  }
  const secret = SECRET_ASSIGNMENT.exec(redacted);
  return redactUrlUserinfo(secret === null ? redacted : `${secret[0]}${REDACTED}`);
}

/**
 * An assignment, up to `=`, of a key whose value can hold a secret (see isSecretConfigKey):
 * `sendemail[.<identity>].smtpPass`, `imap.pass`, `imap.tunnel`, `core.sshCommand`,
 * `core.gitProxy`, and a proxy (`http[.<url>].proxy`, `remote.<name>.proxy`).
 */
const SECRET_ASSIGNMENT =
  /^(?:-c|--config=)?(?:sendemail\.(?:[^\s=]*\.)?smtppass|imap\.(?:pass|tunnel)|core\.(?:sshcommand|gitproxy)|(?:http|remote)\.(?:[^\s=]*\.)?proxy)=/i;

/** A `credential.helper` or `credential.<url>.helper` assignment of a shell script, up to `!`. */
const INLINE_HELPER = /^(?:-c|--config=)?credential\.(?:\S*\.)?helper=!/i;

/** `credential.` at the start of a word, after `-c` or `--config=` if any. */
const CREDENTIAL_PREFIX = /^(?:-c|--config=)?credential\./i;

/**
 * Return a copy of `argv` with {@link redactArgvWord} applied to every word. In a `git config`
 * call, every word after the name (the key or name pattern) is replaced by `***`, whatever the key,
 * and so is a `--value` or `--default` value before it: a value pattern can match a header without
 * naming one. Elsewhere, every word after a bare `http.<url>.extraHeader` key is replaced.
 */
export function redactArgv(argv: readonly string[]): string[] {
  const command = commandIndex(argv);
  const config = command !== -1 && argv[command] === 'config' ? command : -1;
  // `git submodule foreach <command>`, `git bisect run <command>` and `git for-each-repo` run a
  // command of their own, which can be `git config` with a header value: every word after
  // `foreach`, `run` or `for-each-repo` is hidden.
  const foreach = nestedCommandIndex(argv, command);
  const result: string[] = [];
  let afterKey = false;
  let afterName = false;
  let subcommand = true;
  let valueNext = false;
  let afterSeparator = false;
  for (const [index, word] of argv.entries()) {
    if (afterKey || afterName || valueNext || (foreach !== -1 && index > foreach)) {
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

/** The index after which a command that runs another command passes that command, or -1. */
function nestedCommandIndex(argv: readonly string[], command: number): number {
  switch (command === -1 ? undefined : argv[command]) {
    case 'submodule':
      return argv.indexOf('foreach', command + 1);
    case 'bisect':
      return argv.indexOf('run', command + 1);
    case 'for-each-repo':
      return command;
    default:
      return -1;
  }
}

/** Commands that the argv rules look for even as the first word. */
const RECOGNIZED_COMMAND = new Set(['config', 'submodule', 'bisect', 'for-each-repo']);

/**
 * The index of the command word, or -1. Git's global options before it (and the arguments of
 * `-c`, `-C`, `--git-dir`, `--work-tree`, `--namespace`, `--super-prefix`, `--attr-source`,
 * `--config-env` and `--shallow-file`) are skipped, and so is a first word that names the program
 * (any first word other than `config`, `submodule`, `bisect` or `for-each-repo`). With `start`
 * (an argv whose first word is known to be the program), the search starts there instead.
 */
export function commandIndex(argv: readonly string[], start = 0): number {
  let index = start;
  let program = start === 0;
  while (index < argv.length) {
    const word = argv[index] as string;
    if (GLOBAL_ARGUMENT_OPTION.test(word)) {
      index += 2;
    } else if (word.startsWith('-')) {
      index += 1;
    } else if (RECOGNIZED_COMMAND.has(word)) {
      return index;
    } else if (program && index === 0) {
      index += 1;
    } else {
      return index;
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
