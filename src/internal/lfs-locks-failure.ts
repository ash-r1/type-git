/**
 * Telling a failed `git lfs locks --json` from an empty answer.
 *
 * git-lfs prints `[]` and exits 0 when its request to the lock server fails, whatever the failure
 * (command_locks.go writes the JSON and returns without the error, in git-lfs 2 and 3). Its trace
 * (`GIT_TRACE=1`) shows each request (`trace git-lfs: HTTP: GET <url>`) and the status of its
 * answer (`trace git-lfs: HTTP: 403`), so `lfsLocks` runs it with the trace on and reads them.
 */

import type { GitErrorCategory } from '../core/types.js';
import { detectErrorCategory } from '../parsers/index.js';

/** A line of Git's or git-lfs's trace (`GIT_TRACE=1`): a time, then `trace` or `<file>.c:<n>`. */
const TRACE_LINE = /^\d{2}:\d{2}:\d{2}\.\d+ +(?:trace |[\w./-]+\.c:\d+ +trace: )/;
/**
 * git-lfs traces a request as `HTTP: <METHOD> <url without the query>` and the status of its
 * answer as `HTTP: <status>`; it also traces each chunk of a JSON or text answer's body as
 * `HTTP: <chunk>` (lfshttp/verbose.go), and a chunk can read like either. So a status counts only
 * while a request waits for its answer (a `403` chunk after it does not), and once the first
 * request is answered, a line counts as a new request only when git-lfs would send one: the same
 * method and URL (the locks endpoint) after a 401 or 407 (the retry with credentials) or after a
 * whole JSON body that names a next page (`next_cursor`). A chunk such as `GET https://h/x`, or a
 * repeat of the request line before the body is whole, is body. A body that git-lfs traced over
 * several lines (pretty-printed JSON) does not read as whole, so a next page after it is not seen.
 */
const HTTP_REQUEST = /trace git-lfs: HTTP: ([A-Z]+ https?:\/\/\S+)\s*$/;
const HTTP_CHUNK = /trace git-lfs: HTTP: (.*)$/;
const HTTP_STATUS = /trace git-lfs: HTTP: (\d{3})\s*$/;
/** A line only a failure prints, such as a credential helper that could not ask for a name. */
const FAILURE_LINE = /^(?:fatal|error): /m;

/** `stderr` split into the trace lines and the rest (as Git wrote it, without those lines). */
export function splitTrace(stderr: string): { trace: string[]; rest: string } {
  const trace: string[] = [];
  const rest: string[] = [];
  for (const line of stderr.split('\n')) {
    (TRACE_LINE.test(line) ? trace : rest).push(line);
  }
  return { trace, rest: rest.join('\n') };
}

/** Why a `git lfs locks --json` that exited 0 failed, or `undefined` when nothing shows it. */
export type LfsLocksFailure = {
  /** What went wrong, for the error message. */
  reason: string;
  category: GitErrorCategory;
  /** The trace lines of the requests and their answers, without the traced body chunks. */
  exchange: string[];
};

/**
 * The failure the trace and the other standard error lines (`rest`) of a `git lfs locks --json`
 * that exited 0 show: the last request to the lock server got no answer (a broken connection), or
 * the last answer was 400 or more, or, when no request shows, git-lfs printed a `fatal:` or
 * `error:` line (as when it could not get credentials before asking). `undefined` otherwise: after
 * an answer below 400 (a `fatal:` of a credential helper that another helper followed did not stop
 * the listing), and when nothing shows (a remote without an HTTP lock server, where the trace tells
 * nothing). A TLS failure shows as a request without an answer (`network`). A later page is seen
 * only after a first page whose body git-lfs traced on one line (see above).
 */
export function lfsLocksFailure(
  trace: readonly string[],
  rest: string,
): LfsLocksFailure | undefined {
  let request: string | undefined;
  let requested = false;
  let answered = false;
  let status = 0;
  // the body traced since the last status, chunk after chunk
  let body = '';
  const exchange: string[] = [];
  for (const line of trace) {
    const asked = HTTP_REQUEST.exec(line)?.[1];
    const again =
      answered && asked === request && (status === 401 || status === 407 || namesNextPage(body));
    if (asked !== undefined && (request === undefined || again)) {
      request = asked;
      requested = true;
      answered = false;
      exchange.push(line);
      continue;
    }
    const match = HTTP_STATUS.exec(line);
    if (match && requested && !answered) {
      answered = true;
      status = Number(match[1]);
      body = '';
      exchange.push(line);
      continue;
    }
    if (answered) {
      body += HTTP_CHUNK.exec(line)?.[1] ?? '';
    }
  }
  if (requested && !answered) {
    return { reason: 'the lock server did not answer', category: 'network', exchange };
  }
  if (requested && status >= 400) {
    return {
      reason: `the lock server answered HTTP ${status}`,
      category: statusCategory(status),
      exchange,
    };
  }
  // An answer to the last request: a `fatal:` line before it (a credential helper that failed
  // before another one answered) did not stop the listing.
  if (requested) {
    return undefined;
  }
  if (FAILURE_LINE.test(rest)) {
    return { reason: rest.trim(), category: detectErrorCategory(rest), exchange };
  }
  return undefined;
}

/** Whether a traced answer body is a whole JSON object with a `next_cursor` to ask for. */
function namesNextPage(body: string): boolean {
  try {
    const parsed: unknown = JSON.parse(body);
    const cursor =
      typeof parsed === 'object' && parsed !== null
        ? (parsed as Record<string, unknown>)['next_cursor']
        : undefined;
    return typeof cursor === 'string' && cursor !== '';
  } catch {
    return false;
  }
}

/** The category of a lock server's answer: as git-lfs's own messages for it are classified. */
function statusCategory(status: number): GitErrorCategory {
  if (status === 401 || status === 403 || status === 407) {
    return 'auth';
  }
  if (status === 404 || status === 429 || status >= 500) {
    return 'lfs';
  }
  return 'unknown';
}
