/** Recognition of Git LFS failures that a retry cannot fix, for `GitError.isRetryable()`. */

/**
 * What git-lfs's smudge filter (run by `clone`, `checkout`, `switch` and the like) puts before a
 * transfer error on the same line: `Error downloading object: <path> (<short oid>): Smudge error:
 * Error downloading <path> (<oid>): <error>`. `git lfs fetch` and `pull` print `<error>` alone.
 */
export const LFS_SMUDGE_PREFIX: string =
  'Error downloading object: [\\s\\S]*?Smudge error: Error downloading [\\s\\S]*? \\([0-9a-f]{64}\\): ';

/**
 * git-lfs's messages for a server that is out of space (a 507 answer to an upload or to the
 * batch request without a message of its own, and a 507 error for one object of a batch response:
 * `[<oid>] <server's message>: [507] <server's message>`) and for a downloaded object whose
 * content does not match its ID. They keep the `lfs` category, but a retry sends or fetches the
 * whole object again and fails the same way until someone frees space or repairs the object.
 */
export const LFS_STORAGE_FULL: readonly RegExp[] = [
  /^(?:batch (?:request|response): )?(?:LFS: )?Insufficient server storage: /m,
  new RegExp(`^(?:${LFS_SMUDGE_PREFIX})?\\[[0-9a-f]{64}\\] .*: \\[507\\] `, 'm'),
];
export const LFS_CONTENT_MISMATCH: RegExp = new RegExp(
  `^(?:${LFS_SMUDGE_PREFIX})?expected OID [0-9a-f]{64}, got [0-9a-f]{64} after \\d+ bytes written$`,
  'm',
);

/**
 * git-lfs's message for an object the server does not have (a 404 error for one object of a
 * batch response: `[<oid>] Object does not exist: [404] Object does not exist`, the server's own
 * words on both sides), and for a 404 answer without a message of its own (`Repository or object
 * not found: <url>`, lfshttp/errors.go). A retry asks for the same object until someone pushes
 * it.
 */
export const LFS_OBJECT_MISSING: RegExp = new RegExp(
  `^(?:${LFS_SMUDGE_PREFIX})?(?:\\[[0-9a-f]{64}\\] .*: \\[404\\] |` +
    `(?:batch (?:request|response): )?(?:LFS: )?Repository or object not found: )`,
  'm',
);

/**
 * The same 404 answer after the prefix of `git lfs lock` or `unlock` (a server without the locks
 * API, or a wrong URL), and the trace line of a 404 answer as the last answer of git-lfs's requests
 * (`trace git-lfs: HTTP: 404`, as `lfsLocks` reads it).
 */
const LFS_LOCKS_API_MISSING = new RegExp(
  '^(?:Locking .+ failed|Lock failed|Unable to unlock .+|unable to get lock (?:ID|id)): ' +
    '(?:LFS: )?Repository or object not found: ',
  'm',
);
const LFS_HTTP_STATUS_TRACE = /trace git-lfs: HTTP: (\d{3})\s*$/gm;

/** Whether the last answer git-lfs's trace shows in `stderr` is a 404. */
function lastTracedStatusIs404(stderr: string): boolean {
  let last: string | undefined;
  for (const match of stderr.matchAll(LFS_HTTP_STATUS_TRACE)) {
    last = match[1];
  }
  return last === '404';
}

/** Whether `stderr` holds one of the git-lfs failures above. */
export function hasPermanentLfsFailure(stderr: string): boolean {
  return (
    LFS_CONTENT_MISMATCH.test(stderr) ||
    LFS_OBJECT_MISSING.test(stderr) ||
    LFS_LOCKS_API_MISSING.test(stderr) ||
    lastTracedStatusIs404(stderr) ||
    LFS_STORAGE_FULL.some((p) => p.test(stderr))
  );
}
