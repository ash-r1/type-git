import { describe, expect, it } from 'vitest';
import { lfsLocksFailure, splitTrace } from './lfs-locks-failure.js';

const T = '10:34:18.153089 trace git-lfs: ';
const exec = '10:33:26.092262 git.c:749               trace: exec: git-lfs locks --json';

function failureOf(stderr: string) {
  const { trace, rest } = splitTrace(stderr);
  const failure = lfsLocksFailure(trace, rest);
  if (failure === undefined) {
    return undefined;
  }
  const { exchange: _exchange, ...rest2 } = failure;
  return rest2;
}

describe('lfsLocksFailure', () => {
  it('splits the trace lines of Git and git-lfs from the rest', () => {
    const { trace, rest } = splitTrace(
      `${exec}\n${T}HTTP: GET http://h/r.git/info/lfs/locks\nfatal: could not read Username\n`,
    );
    expect(trace).toHaveLength(2);
    expect(rest).toBe('fatal: could not read Username\n');
  });

  it('is undefined for a request the server answered with 200, also after a 401', () => {
    expect(failureOf(`${T}HTTP: GET http://h/locks\n${T}HTTP: 200\n${T}HTTP: {"locks":[]}`)).toBe(
      undefined,
    );
    expect(
      failureOf(
        `${T}HTTP: GET http://h/locks\n${T}HTTP: 401\n${T}creds: git credential fill\n` +
          `${T}HTTP: GET http://h/locks\n${T}HTTP: 200`,
      ),
    ).toBe(undefined);
  });

  it('does not read a body chunk after the status as a request or a status', () => {
    // git-lfs traces each chunk of a JSON answer's body as `HTTP: <chunk>`, split where a read ends
    const ok = `${T}HTTP: GET http://h/locks\n${T}HTTP: 200\n${T}HTTP: {"locks":[{"id":"`;
    expect(failureOf(`${ok}\n${T}HTTP: 403\n${T}HTTP: ","path":"a"}]}`)).toBe(undefined);
    expect(failureOf(`${ok}1","path":"\n${T}HTTP: GET file\n${T}HTTP: "}]}`)).toBe(undefined);
    expect(failureOf(`${ok}1","path":"\n${T}HTTP: GET https://h/x\n${T}HTTP: "}]}`)).toBe(
      undefined,
    );
    expect(failureOf(`${ok}1","path":"\n${T}HTTP: GET https://h/x`)).toBe(undefined);
    // a chunk that repeats the request line, with no status after it: the 200 decides
    expect(failureOf(`${ok}1","path":"\n${T}HTTP: GET http://h/locks\n${T}HTTP: "}]}`)).toBe(
      undefined,
    );
    expect(failureOf(`${ok}1","path":"\n${T}HTTP: GET http://h/locks`)).toBe(undefined);
    // a chunk that repeats the request line, then a status-like chunk: still body
    expect(
      failureOf(`${ok}1","path":"\n${T}HTTP: GET http://h/locks\n${T}HTTP: 503\n${T}HTTP: "}]}`),
    ).toBe(undefined);
    // the next page, not answered
    expect(failureOf(`${ok}1"}],"next_cursor":"2"}\n${T}HTTP: GET http://h/locks`)).toEqual({
      reason: 'the lock server did not answer',
      category: 'network',
    });
    // a cursor split over two chunks still names the next page
    expect(
      failureOf(
        `${ok}1"}],"next_cur\n${T}HTTP: sor":"2"}\n${T}HTTP: GET http://h/locks\n${T}HTTP: 503`,
      ),
    ).toEqual({ reason: 'the lock server answered HTTP 503', category: 'lfs' });
    // a body cut inside the cursor is not whole: what follows is still body
    expect(
      failureOf(
        `${T}HTTP: GET http://h/locks\n${T}HTTP: 200\n${T}HTTP: {"locks":[],"next_cursor":"x\n` +
          `${T}HTTP: GET http://h/locks\n${T}HTTP: 503\n${T}HTTP: "}`,
      ),
    ).toBe(undefined);
    // the last page names no next one
    expect(
      failureOf(`${ok}1"}],"next_cursor":""}\n${T}HTTP: GET http://h/locks\n${T}HTTP: 503`),
    ).toBe(undefined);
    // the next page, answered
    expect(
      failureOf(`${ok}1"}],"next_cursor":"2"}\n${T}HTTP: GET http://h/locks\n${T}HTTP: 503`),
    ).toEqual({ reason: 'the lock server answered HTTP 503', category: 'lfs' });
    // a status after the body of a 401 and a new request still counts
    expect(
      failureOf(
        `${T}HTTP: GET http://h/locks\n${T}HTTP: 401\n${T}HTTP: {"message":"no"}\n` +
          `${T}HTTP: GET http://h/locks\n${T}HTTP: 403\n${T}HTTP: 200`,
      ),
    ).toEqual({ reason: 'the lock server answered HTTP 403', category: 'auth' });
  });

  it('keeps the requests and answers, without the body chunks, for the error', () => {
    const { trace, rest } = splitTrace(
      `${T}HTTP: GET http://h/locks\n${T}HTTP: 503\n${T}HTTP: {"message":"\n${T}HTTP: 404\n` +
        `${T}HTTP: "}`,
    );
    expect(lfsLocksFailure(trace, rest)?.exchange).toEqual([
      `${T}HTTP: GET http://h/locks`,
      `${T}HTTP: 503`,
    ]);
  });

  it('is undefined when no request shows and nothing failed', () => {
    expect(failureOf(`${exec}\n${T}Error loading current ref: Git can't resolve ref: "HEAD"`)).toBe(
      undefined,
    );
    expect(failureOf('')).toBe(undefined);
  });

  it.each([
    [401, 'auth'],
    [403, 'auth'],
    [404, 'lfs'],
    [429, 'lfs'],
    [503, 'lfs'],
    [407, 'auth'],
    [409, 'unknown'],
  ] as const)('takes a last answer %i as a failure of category %s', (status, category) => {
    expect(
      failureOf(`${T}HTTP: GET http://h/locks\n${T}HTTP: ${status}\n${T}HTTP: {"message":"x"}`),
    ).toEqual({ reason: `the lock server answered HTTP ${status}`, category });
  });

  it('takes a request without an answer as a network failure', () => {
    expect(failureOf(`${T}HTTP: GET http://127.0.0.1:1/r.git/info/lfs/locks`)).toEqual({
      reason: 'the lock server did not answer',
      category: 'network',
    });
  });

  it('is undefined when a credential helper failed before another one let the request through', () => {
    expect(
      failureOf(
        `${T}HTTP: GET http://h/locks\n${T}HTTP: 401\n` +
          'fatal: No credential store has been selected.\n' +
          `${T}HTTP: GET http://h/locks\n${T}HTTP: 200\n`,
      ),
    ).toBe(undefined);
  });

  it('takes a fatal line without a request as a failure', () => {
    const failure = failureOf(
      `${T}creds: git credential fill ("http", "h", "")\n` +
        "fatal: could not read Username for 'http://h': terminal prompts disabled\n",
    );
    expect(failure?.reason).toBe(
      "fatal: could not read Username for 'http://h': terminal prompts disabled",
    );
    expect(failure?.category).toBe('auth');
  });
});
