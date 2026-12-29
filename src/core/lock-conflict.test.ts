/** `GitError.isLockConflict()` against the lock messages of Git 2.43 and 2.56.1. */

import { describe, expect, it } from 'vitest';
import { detectErrorCategory } from '../parsers/index.js';
import { GitError } from './types.js';

describe('lock conflicts', () => {
  const STALE_243 = [
    '',
    'Another git process seems to be running in this repository, e.g.',
    "an editor opened by 'git commit'. Please make sure all processes",
    'are terminated then try again. If it still fails, a git process',
    'may have crashed in this repository earlier:',
    'remove the file manually to continue.',
  ].join('\n');
  const STALE_256 =
    '\nAnother git process seems to be running in this repository, or the lock file may be stale';

  it.each([
    // Git 2.56.1 lockfile.c, through die(), error() and the ref backends.
    `fatal: Unable to create '/repo/.git/index.lock': File exists.\n${STALE_256}\n`,
    `error: Unable to create '/repo/.git/index.lock': File exists.\n${STALE_256}\nerror: could not write index\n`,
    `fatal: cannot lock ref 'HEAD': Unable to create '/repo/.git/HEAD.lock': File exists.\n${STALE_256}\n`,
    `fatal: update_ref failed for ref 'refs/heads/b': cannot lock ref 'refs/heads/b': Unable to create '/repo/.git/refs/heads/b.lock': File exists.\n${STALE_256}\n`,
    `error: could not delete reference refs/heads/b: Unable to create '/repo/.git/packed-refs.lock': File exists.\n${STALE_256}\n`,
    `fatal: Unable to create '/repo/.git/shallow.lock': File exists.\n\nLock was held by process 42, which is no longer running; the lock file appears to be stale\n`,
    // Git before 2.56 words the second paragraph differently.
    `fatal: Unable to create '/repo/.git/index.lock': File exists.\n${STALE_243}\n`,
    // Git for Windows: drive-letter paths and CRLF line ends.
    "fatal: Unable to create 'C:/Users/me/repo/.git/index.lock': File exists.\r\n\r\nAnother git process seems to be running in this repository\r\n",
    "fatal: cannot lock ref 'refs/heads/main': Unable to create 'C:/work/repo/.git/refs/heads/main.lock': File exists.\r\n",
    // After a progress update that ends with a bare carriage return.
    `Rebasing (1/4)\rRebasing (2/4)\rerror: Unable to create '/repo/.git/index.lock': File exists.\n${STALE_256}\n`,
    // config.c, which names the config file rather than its lock.
    'error: could not lock config file .git/config: File exists\n',
    'error: could not lock config file C:/Users/me/.gitconfig: File exists\r\n',
    // sequencer.c (cherry-pick, revert, rebase).
    "error: could not lock '.git/MERGE_MSG': File exists\n",
    "error: could not lock '.git/rebase-merge/git-rebase-todo': File exists\n",
    // The reftable backend.
    'fatal: cannot lock references\n',
    "fatal: update_ref failed for ref 'refs/heads/x': cannot lock references\n",
    'error: cannot lock references\n',
  ])('recognizes %j as a lock conflict', (stderr) => {
    expect(new GitError('NonZeroExit', 'failed', { stderr }).isLockConflict()).toBe(true);
    // A file lock is a `permission` error, whichever line reports it.
    expect(detectErrorCategory(stderr)).toBe('permission');
  });
  it('redacts URL user information in the push rejections it reports', () => {
    const stderr = ' ! [remote rejected] main -> main (see https://u:pw@h.test/x)\n';
    const [rejection] = new GitError('NonZeroExit', 'failed', { stderr }).pushRejections();
    expect(rejection?.reason).toBe('see https://***@h.test/x');
  });

  it('reads the redacted stderr through a Proxy around the error', () => {
    const stderr = "fatal: Unable to create '/r/.git/index.lock': File exists.";
    const error = new Proxy(new GitError('NonZeroExit', 'failed', { stderr }), {});
    expect(error.isLockConflict()).toBe(true);
    expect(error.pushRejections()).toEqual([]);
  });

  it.each([
    // Other lock-file failures.
    ["fatal: Unable to create '/repo/.git/index.lock': Permission denied", 'permission'],
    ["error: Unable to create '/repo/.git/index.lock': Permission denied", 'permission'],
    ["error: cannot lock ref 'refs/heads/main': is at 1111 but expected 2222", 'permission'],
    ['error: could not lock config file /etc/gitconfig: Permission denied', 'permission'],
    // Section rename/removal gives no reason, so a lock and a permission failure look alike.
    ['error: could not lock config file .git/config', 'unknown'],
    ["error: could not lock '.git/MERGE_MSG': Permission denied", 'permission'],
    // Lowercase die_errno() messages (wrapper.c xopen()), and unlink failures.
    ["fatal: unable to create '/repo/out.txt': Permission denied", 'permission'],
    ["warning: x\nerror: unable to unlink '/repo/f': Permission denied", 'permission'],
    ["remote: error: unable to unlink '/srv/r.git/f': Permission denied", 'unknown'],
    // CRLF line ends and a progress line ending in a bare carriage return.
    ['error: could not lock config file C:/r/.git/config: Permission denied\r\n', 'permission'],
    [
      "Rebasing (1/2)\rerror: cannot lock ref 'refs/heads/main': is at 1 but expected 2",
      'permission',
    ],
    // A lock in the remote repository is not this repository's lock, colored or not (the
    // remote's `color.ui` colors its `error:`).
    [
      "remote: error: cannot lock ref 'refs/heads/main': Unable to create '/srv/r.git/refs/heads/main.lock': File exists.",
      'unknown',
    ],
    [
      "remote: \u001b[1;31merror\u001b[m: cannot lock ref 'refs/heads/main': Unable to create '/srv/r.git/refs/heads/main.lock': File exists.",
      'unknown',
    ],
    ["remote: fatal: Unable to create '/srv/r.git/index.lock': File exists.", 'unknown'],
    // Not a lock file, or not Git's own line.
    ["fatal: Unable to create '/repo/out.txt': File exists.", 'unknown'],
    ["hint: Unable to create '/repo/.git/index.lock': File exists.", 'unknown'],
    ['CONFLICT (content): Merge conflict in index.lock', 'conflict'],
    ["hint: error: cannot lock ref 'refs/heads/main'", 'unknown'],
  ])('does not count %j (category %s)', (stderr, category) => {
    expect(new GitError('NonZeroExit', 'failed', { stderr }).isLockConflict()).toBe(false);
    expect(detectErrorCategory(stderr)).toBe(category);
  });

  it('keeps a conflict a conflict when a lock line follows it', () => {
    const stderr =
      "CONFLICT (content): Merge conflict in f\nfatal: Unable to create '/r/.git/index.lock': File exists.\n";
    expect(new GitError('NonZeroExit', 'failed', { stderr }).isLockConflict()).toBe(true);
    expect(detectErrorCategory(stderr)).toBe('conflict');
  });

  it('needs stderr', () => {
    expect(new GitError('Aborted', 'aborted').isLockConflict()).toBe(false);
  });
});
