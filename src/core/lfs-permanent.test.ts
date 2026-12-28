import { describe, expect, it } from 'vitest';
import { detectErrorCategory } from '../parsers/index.js';
import { GitError } from './types.js';

const OID = 'f3999ee7afd7381d2e04b55b6ca5436c0e296ac8ee341dcb8160b1f4eb2b6059';

function lfsError(stderr: string): GitError {
  return new GitError('NonZeroExit', 'failed', { stderr }, detectErrorCategory(stderr));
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

  it('stays true for other LFS failures', () => {
    const error = lfsError(
      'batch response: Fatal error: internal error\n' +
        "Errors logged to '/r/.git/lfs/logs/20261228T144602.530211868.log'.\n",
    );
    expect(error.category).toBe('lfs');
    expect(error.isRetryable()).toBe(true);
  });

  it('reads the stderr Git wrote, not the redacted copy', () => {
    const error = lfsError(
      `LFS: Insufficient server storage: https://user:secret@example.com/obj/${OID}\n`,
    );
    expect(error.context.stderr).not.toContain('secret');
    expect(error.isRetryable()).toBe(false);
  });
});
