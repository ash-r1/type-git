import { describe, expect, it } from 'vitest';
import { detectErrorCategory } from '../parsers/index.js';
import { GitError, type GitErrorCategory } from './types.js';

const OID = 'f3999ee7afd7381d2e04b55b6ca5436c0e296ac8ee341dcb8160b1f4eb2b6059';

function lfsError(stderr: string): GitError {
  return new GitError('NonZeroExit', 'failed', { stderr }, detectErrorCategory(stderr));
}

/**
 * What `git clone` printed when git-lfs 3.8.1's smudge filter failed against a local LFS server
 * (`git lfs fetch` and `pull` print the same failures without the smudge prefix).
 */
function smudgeClone(error: string, path = 'a.bin'): string {
  const oid = 'ac64956bfb8b88d81f18a14627f9e7a1b5a9cdf2034344cbe78817d474154fb8';
  return (
    "Cloning into '/w/x0'...\ndone.\nDownloading a.bin (3.0 MB)\n" +
    `Error downloading object: ${path} (ac64956): Smudge error: Error downloading ${path} (${oid}): ` +
    `${error.replaceAll('<oid>', oid)}\n\n` +
    "Errors logged to '/w/x0/.git/lfs/logs/20261228T171624.778742091.log'.\n" +
    'Use `git lfs logs last` to view the log.\n' +
    "error: external filter 'git-lfs filter-process' failed\n" +
    `fatal: ${path}: smudge filter lfs failed\n` +
    'warning: Clone succeeded, but checkout failed.\n' +
    "You can inspect what was checked out with 'git status'\n" +
    "and retry with 'git restore --source=HEAD :/'\n"
  );
}

describe('isRetryable() for Git LFS failures', () => {
  it('is false for a server out of space and for content that does not match its ID', () => {
    // git-lfs 3.8.1 output against a local LFS server.
    for (const stderr of [
      `LFS: Insufficient server storage: http://127.0.0.1:46277/obj/${OID}\n`,
      `[${OID}] Insufficient Storage: [507] Insufficient Storage\n`,
      `[${OID}] Repository quota exceeded: [507] Repository quota exceeded\n`,
      `expected OID ${OID}, got 70ff3746fef0f655797a4b67519cd47128158c55341687737f86c86107b41a65 after 314572800 bytes written\n` +
        "Failed to fetch some objects from 'http://127.0.0.1:43169/lfs'\n",
    ]) {
      const error = lfsError(stderr);
      expect(error.category).toBe('lfs');
      expect(error.isRetryable()).toBe(false);
    }
  });

  it('is false for an object the server does not have', () => {
    // git-lfs 3.8.1 `lfs pull` and `lfs fetch` against an LFS server that answers 404 for the
    // object in its batch response; before this, the category was unknown.
    for (const stderr of [
      `[${OID}] Object does not exist: [404] Object does not exist\n` +
        "Failed to fetch some objects from 'http://127.0.0.1:38537/r.git/info/lfs'\n",
      `Fetching reference refs/heads/main\n[${OID}] Not Found: [404] Not Found\n` +
        "error: failed to fetch some objects from 'http://127.0.0.1:38537/r.git/info/lfs'\n",
    ]) {
      const error = lfsError(stderr);
      expect(error.category).toBe('lfs');
      expect(error.isRetryable()).toBe(false);
    }
  });

  it('stays true for other LFS failures', () => {
    const error = lfsError(
      'batch response: Fatal error: internal error\n' +
        "Errors logged to '/r/.git/lfs/logs/20261228T144602.530211868.log'.\n",
    );
    expect(error.category).toBe('lfs');
    expect(error.isRetryable()).toBe(true);
  });

  it('classifies a failed smudge during clone or checkout like the same failure in fetch', () => {
    const cases: [string, GitErrorCategory, boolean][] = [
      [
        'expected OID <oid>, got a7bccb43d4c594583ab8c1d4fc457b61ddc084279527df0b67f0d5b274cb8876 after 3000000 bytes written',
        'lfs',
        false,
      ],
      ['LFS: Get "http://127.0.0.1:45005/obj/<oid>": EOF', 'network', true],
      [
        'batch response: Post "http://127.0.0.1:9/lfs/objects/batch": dial tcp 127.0.0.1:9: connect: connection refused',
        'network',
        true,
      ],
      ['[<oid>] Insufficient Storage: [507] Insufficient Storage', 'lfs', false],
      ['batch response: Fatal error: internal error for the check', 'lfs', true],
    ];
    for (const [message, category, retryable] of cases) {
      const error = lfsError(smudgeClone(message));
      expect(error.category, message).toBe(category);
      expect(error.isRetryable(), message).toBe(retryable);
      // git-lfs puts a path with a line break in it into the prefix as it is.
      const broken = lfsError(smudgeClone(message, 'a\nb.bin'));
      expect(broken.category, message).toBe(category);
      expect(broken.isRetryable(), message).toBe(retryable);
    }
  });

  it('is false when one object of a transfer failed for good and another broke off', () => {
    // git-lfs prints the failure of each object of the transfer.
    const error = lfsError(
      `LFS: Get "http://127.0.0.1:45005/obj/${OID}": unexpected EOF\n` +
        `expected OID ${OID}, got 70ff3746fef0f655797a4b67519cd47128158c55341687737f86c86107b41a65 after 314572800 bytes written\n` +
        "Failed to fetch some objects from 'http://127.0.0.1:43169/lfs'\n",
    );
    expect(error.category).toBe('lfs');
    expect(error.isRetryable()).toBe(false);
  });

  it('keeps a failed smudge filter alone in the lfs category', () => {
    const error = lfsError(
      "error: external filter 'git-lfs filter-process' failed\n" +
        'fatal: a.bin: smudge filter lfs failed\n',
    );
    expect(error.category).toBe('lfs');
    expect(error.isRetryable()).toBe(true);
  });
});
