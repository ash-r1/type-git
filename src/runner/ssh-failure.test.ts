/**
 * The message of a failed ssh transport: ssh's reason before Git's `Could not read from remote
 * repository.`, from stderr recorded with OpenSSH 9.6 (client and sshd on localhost, Git 2.43).
 * The category stays what the stderr gives.
 */

import { describe, expect, it } from 'vitest';
import type { RuntimeAdapters } from '../core/adapters.js';
import type { GitErrorCategory } from '../core/types.js';
import { CliRunner } from './cli-runner.js';

const HINT =
  'fatal: Could not read from remote repository.\n\n' +
  'Please make sure you have the correct access rights\nand the repository exists.\n';

const runner = new CliRunner({} as RuntimeAdapters);

function failure(stderr: string, argv = ['git', 'ls-remote', 'ssh://git@host/r.git']) {
  const error = runner.mapError(
    { stdout: '', stderr, exitCode: 128, aborted: false },
    { type: 'global' },
    argv,
  );
  if (error === null) {
    throw new Error('expected an error');
  }
  return { message: error.message, category: error.category as GitErrorCategory };
}

describe('GitError message of a failed ssh transport', () => {
  it('names an unknown host key', () => {
    expect(
      failure(
        'No ED25519 host key is known for [127.0.0.1]:2222 and you have requested strict checking.\r\n' +
          'Host key verification failed.\r\n' +
          HINT,
      ),
    ).toEqual({
      message:
        'No ED25519 host key is known for [127.0.0.1]:2222 and you have requested strict checking.\n' +
        'Host key verification failed.\nCould not read from remote repository.',
      category: 'unknown',
    });
  });

  it('names a changed host key, without the notice before it', () => {
    const stderr =
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\r\n' +
      '@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @\r\n' +
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\r\n' +
      'IT IS POSSIBLE THAT SOMEONE IS DOING SOMETHING NASTY!\r\n' +
      'The fingerprint for the ED25519 key sent by the remote host is\n' +
      'SHA256:O5n8CRCvbWS+I3uf7/xpTycDA0gzvAYclJ2TSs/avEg.\r\n' +
      'Please contact your system administrator.\r\n' +
      'Offending ED25519 key in /home/u/.ssh/known_hosts:1\r\n' +
      "  ssh-keygen -f '/home/u/.ssh/known_hosts' -R '[127.0.0.1]:2222'\r\n" +
      'Host key for [127.0.0.1]:2222 has changed and you have requested strict checking.\r\n' +
      'Host key verification failed.\r\n' +
      HINT;
    expect(failure(stderr)).toEqual({
      message:
        'Host key for [127.0.0.1]:2222 has changed and you have requested strict checking.\n' +
        'Host key verification failed.\nCould not read from remote repository.',
      category: 'unknown',
    });
  });

  it('names a refused key, a refused connection and an unknown host name', () => {
    expect(failure(`git@127.0.0.1: Permission denied (publickey).\r\n${HINT}`)).toEqual({
      message:
        'git@127.0.0.1: Permission denied (publickey).\nCould not read from remote repository.',
      category: 'auth',
    });
    expect(
      failure(`ssh: connect to host 127.0.0.1 port 2223: Connection refused\r\n${HINT}`),
    ).toEqual({
      message:
        'ssh: connect to host 127.0.0.1 port 2223: Connection refused\nCould not read from remote repository.',
      category: 'network',
    });
    expect(
      failure(
        `Cloning into 'r'...\nssh: Could not resolve hostname no-such-host.invalid: Name or service not known\r\n${HINT}`,
        ['git', 'clone', 'ssh://git@no-such-host.invalid/r.git', 'r'],
      ),
    ).toEqual({
      message:
        'ssh: Could not resolve hostname no-such-host.invalid: Name or service not known\nCould not read from remote repository.',
      category: 'network',
    });
  });

  it('leaves out warnings and a server banner', () => {
    const stderr =
      "Warning: Permanently added '[127.0.0.1]:2224' (ED25519) to the list of known hosts.\r\n" +
      'Welcome to the server. ssh: connect to host evil port 1: fake\n' +
      'Warning: Identity file /nonexistent/key not accessible: No such file or directory.\n' +
      `git@127.0.0.1: Permission denied (publickey).\r\n${HINT}`;
    expect(failure(stderr)).toEqual({
      message:
        'git@127.0.0.1: Permission denied (publickey).\nCould not read from remote repository.',
      category: 'auth',
    });
  });

  it('keeps the message where ssh printed no reason, or Git named the repository', () => {
    expect(failure(`remote: ssh: connect to host elsewhere port 1: refused\n${HINT}`).message).toBe(
      'Could not read from remote repository.',
    );
    expect(failure(`ERROR: Repository not found.\n${HINT}`)).toEqual({
      message: 'Could not read from remote repository.',
      category: 'unknown',
    });
    expect(
      failure(`fatal: '/srv/nope.git' does not appear to be a git repository\n${HINT}`).message,
    ).toBe("'/srv/nope.git' does not appear to be a git repository");
  });

  it('keeps plink reasons', () => {
    expect(
      failure(
        `FATAL ERROR: Cannot confirm a host key in batch mode\r\nConnection abandoned.\r\n${HINT}`,
      ),
    ).toEqual({
      message:
        'FATAL ERROR: Cannot confirm a host key in batch mode\nCould not read from remote repository.',
      category: 'unknown',
    });
  });
});
