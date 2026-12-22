/**
 * Tests for parser utilities
 */

import { describe, expect, it } from 'vitest';
import {
  detectErrorCategory,
  parseGitLog,
  parseGitProgress,
  parseLfsProgress,
  parseLines,
  parseLsRemote,
  parseRecords,
  parseWorktreeList,
} from './index.js';

describe('parseLines', () => {
  it('should parse newline-separated output', () => {
    const lines = parseLines('line1\nline2\nline3');
    expect(lines).toEqual(['line1', 'line2', 'line3']);
  });

  it('should skip empty lines by default', () => {
    const lines = parseLines('line1\n\nline2\n');
    expect(lines).toEqual(['line1', 'line2']);
  });

  it('should keep empty lines when requested', () => {
    const lines = parseLines('line1\n\nline2', { keepEmpty: true });
    expect(lines).toEqual(['line1', '', 'line2']);
  });

  it('should trim lines by default', () => {
    const lines = parseLines('  line1  \n  line2  ');
    expect(lines).toEqual(['line1', 'line2']);
  });
});

describe('parseRecords', () => {
  it('should parse NUL-delimited records', () => {
    const records = parseRecords('record1\0record2\0record3');
    expect(records).toEqual(['record1', 'record2', 'record3']);
  });

  it('should handle trailing delimiter', () => {
    const records = parseRecords('record1\0record2\0');
    expect(records).toEqual(['record1', 'record2']);
  });

  it('should handle empty input', () => {
    const records = parseRecords('');
    expect(records).toEqual([]);
  });
});

describe('parseLsRemote', () => {
  it('should parse ls-remote output', () => {
    const stdout = `abc123\trefs/heads/main
def456\trefs/heads/feature
789ghi\trefs/tags/v1.0.0`;

    const refs = parseLsRemote(stdout);
    expect(refs).toEqual([
      { hash: 'abc123', name: 'refs/heads/main' },
      { hash: 'def456', name: 'refs/heads/feature' },
      { hash: '789ghi', name: 'refs/tags/v1.0.0' },
    ]);
  });

  it('should handle empty output', () => {
    const refs = parseLsRemote('');
    expect(refs).toEqual([]);
  });
});

describe('parseGitLog', () => {
  it('should parse git log output with custom format', () => {
    const stdout =
      'abc123\x00abc1\x00parent1 parent2\x00Author Name\x00author@example.com\x001234567890\x00Committer Name\x00committer@example.com\x001234567899\x00Commit subject\x00Commit body\x00';

    const commits = parseGitLog(stdout);
    expect(commits).toHaveLength(1);
    expect(commits[0]).toEqual({
      hash: 'abc123',
      abbrevHash: 'abc1',
      parents: ['parent1', 'parent2'],
      authorName: 'Author Name',
      authorEmail: 'author@example.com',
      authorTimestamp: 1234567890,
      committerName: 'Committer Name',
      committerEmail: 'committer@example.com',
      committerTimestamp: 1234567899,
      subject: 'Commit subject',
      body: 'Commit body',
    });
  });

  it('should handle multiple commits', () => {
    const stdout =
      'hash1\x00h1\x00\x00Author\x00a@e.com\x001000\x00Committer\x00c@e.com\x001001\x00Subject1\x00\x00' +
      'hash2\x00h2\x00hash1\x00Author\x00a@e.com\x001002\x00Committer\x00c@e.com\x001003\x00Subject2\x00Body2\x00';

    const commits = parseGitLog(stdout);
    expect(commits).toHaveLength(2);
    expect(commits[0]?.subject).toBe('Subject1');
    expect(commits[1]?.subject).toBe('Subject2');
    expect(commits[1]?.parents).toEqual(['hash1']);
  });

  it('should trim hash when body ends with newline', () => {
    // When body ends with newline, the next record starts with that newline
    // which would pollute the hash field if not trimmed
    const stdout =
      'hash1\x00h1\x00\x00Author\x00a@e.com\x001000\x00Committer\x00c@e.com\x001001\x00Subject1\x00Body with trailing newline\n\x00' +
      'hash2\x00h2\x00hash1\x00Author\x00a@e.com\x001002\x00Committer\x00c@e.com\x001003\x00Subject2\x00\x00';

    const commits = parseGitLog(stdout);
    expect(commits).toHaveLength(2);
    expect(commits[0]?.hash).toBe('hash1');
    expect(commits[0]?.body).toBe('Body with trailing newline\n');
    expect(commits[1]?.hash).toBe('hash2');
  });
});

describe('parseWorktreeList', () => {
  it('should parse worktree list --porcelain output', () => {
    const stdout = `worktree /path/to/main
HEAD abc123
branch refs/heads/main

worktree /path/to/feature
HEAD def456
branch refs/heads/feature
locked

worktree /path/to/detached
HEAD 789ghi
detached
`;

    const worktrees = parseWorktreeList(stdout);
    expect(worktrees).toHaveLength(3);

    expect(worktrees[0]).toEqual({
      path: '/path/to/main',
      head: 'abc123',
      branch: 'refs/heads/main',
      locked: false,
      prunable: false,
    });

    expect(worktrees[1]).toEqual({
      path: '/path/to/feature',
      head: 'def456',
      branch: 'refs/heads/feature',
      locked: true,
      prunable: false,
    });

    expect(worktrees[2]).toEqual({
      path: '/path/to/detached',
      head: '789ghi',
      branch: undefined,
      locked: false,
      prunable: false,
    });
  });
});

describe('parseGitProgress', () => {
  it('should parse progress with percentage', () => {
    const progress = parseGitProgress('Counting objects: 100% (10/10), done.');
    expect(progress).toEqual({
      phase: 'Counting objects',
      percent: 100,
      current: 10,
      total: 10,
      done: true,
    });
  });

  it('should parse progress without done', () => {
    const progress = parseGitProgress('Compressing objects:  50% (4/8)');
    expect(progress).toEqual({
      phase: 'Compressing objects',
      percent: 50,
      current: 4,
      total: 8,
      done: false,
    });
  });

  it('should parse progress without percentage', () => {
    const progress = parseGitProgress('Receiving objects: 5/10');
    expect(progress).toEqual({
      phase: 'Receiving objects',
      current: 5,
      total: 10,
      percent: 50,
      done: false,
    });
  });

  it('should return null for non-progress lines', () => {
    expect(parseGitProgress('Some other output')).toBeNull();
  });
});

describe('parseLfsProgress', () => {
  it('should parse download progress', () => {
    const progress = parseLfsProgress('download abc123 1000/2000 500');
    expect(progress).toEqual({
      direction: 'download',
      oid: 'abc123',
      bytesSoFar: 1000,
      bytesTotal: 2000,
      bytesTransferred: 500,
    });
  });

  it('should parse upload progress', () => {
    const progress = parseLfsProgress('upload def456 500/1000 250');
    expect(progress).toEqual({
      direction: 'upload',
      oid: 'def456',
      bytesSoFar: 500,
      bytesTotal: 1000,
      bytesTransferred: 250,
    });
  });

  it('should parse checkout progress', () => {
    const progress = parseLfsProgress('checkout ghi789 100/100 100');
    expect(progress).toEqual({
      direction: 'checkout',
      oid: 'ghi789',
      bytesSoFar: 100,
      bytesTotal: 100,
      bytesTransferred: 100,
    });
  });

  it('should return null for invalid lines', () => {
    expect(parseLfsProgress('invalid line')).toBeNull();
    expect(parseLfsProgress('download abc123')).toBeNull();
    expect(parseLfsProgress('invalid abc123 100/200 50')).toBeNull();
  });
});

describe('detectErrorCategory', () => {
  it('should detect auth errors', () => {
    expect(detectErrorCategory('fatal: Authentication failed for')).toBe('auth');
    // GIT_TERMINAL_PROMPT=0 with no credential helper answer: user name, or the password for a
    // user name that is known.
    expect(
      detectErrorCategory(
        "fatal: could not read Username for 'https://example.com': terminal prompts disabled",
      ),
    ).toBe('auth');
    expect(
      detectErrorCategory(
        "fatal: could not read Password for 'https://alice@example.com': terminal prompts disabled",
      ),
    ).toBe('auth');
    // The same words inside a quoted repository path are not an authentication failure.
    expect(
      detectErrorCategory(
        "fatal: '/tmp/could not read Password for x' does not appear to be a git repository",
      ),
    ).not.toBe('auth');
    // Also when the quoted path spans lines, or the message is not the last line.
    expect(
      detectErrorCategory(
        "fatal: '/tmp/x\nfatal: could not read Password for 'https://h': y' does not appear " +
          'to be a git repository\n',
      ),
    ).not.toBe('auth');
    expect(
      detectErrorCategory("fatal: '/tmp/x\nfatal: could not read Password for 'https://h': y'\n"),
    ).not.toBe('auth');
    expect(
      detectErrorCategory(
        "Cloning into 'repo'...\nfatal: could not read Username for 'https://h': " +
          'terminal prompts disabled\n',
      ),
    ).toBe('auth');
    // A submodule clone reports more after the prompt failure.
    expect(
      detectErrorCategory(
        "Cloning into '/w/sub'...\nfatal: could not read Username for 'https://h': " +
          "terminal prompts disabled\nfatal: clone of 'https://h/sub.git' into submodule path " +
          "'/w/sub' failed\nFailed to clone 'sub'. Retry scheduled\n",
      ),
    ).toBe('auth');
    // credential.useHttpPath puts the path, apostrophes included, in the prompt.
    expect(
      detectErrorCategory(
        "fatal: could not read Username for 'https://example.com/it's.git': " +
          'terminal prompts disabled\n',
      ),
    ).toBe('auth');
    expect(detectErrorCategory('Permission denied (publickey).')).toBe('auth');
    expect(detectErrorCategory('HTTP 401 Unauthorized')).toBe('auth');
  });

  it('should detect network errors', () => {
    expect(
      detectErrorCategory(
        "fatal: unable to access 'https://github.com/a/b.git/': Could not resolve host: github.com",
      ),
    ).toBe('network');
    expect(
      detectErrorCategory(
        "fatal: unable to access 'https://h/r.git/': Failed to connect to h port 443 after " +
          '21000 ms: Connection timed out',
      ),
    ).toBe('network');
    // Git for Windows with OpenSSL.
    expect(
      detectErrorCategory(
        "fatal: unable to access 'https://h/r.git/': OpenSSL SSL_read: Connection was reset, " +
          'errno 10054',
      ),
    ).toBe('network');
    // Git prints the URL as it is, so it can contain a quote.
    expect(
      detectErrorCategory(
        "fatal: unable to access 'http://127.0.0.1:9/it's.git/': Failed to connect to " +
          "127.0.0.1 port 9 after 0 ms: Couldn't connect to server",
      ),
    ).toBe('network');
    // curl 8.6 and later report a reply cut off before its Content-Length this way.
    expect(
      detectErrorCategory(
        "fatal: unable to access 'http://h/r.git/': end of response with 970 bytes missing",
      ),
    ).toBe('network');
    // Failures of the pack transfer, after the refs were listed.
    expect(
      detectErrorCategory(
        'error: RPC failed; curl 18 transfer closed with outstanding read data remaining\n' +
          'fatal: early EOF\n',
      ),
    ).toBe('network');
    expect(
      detectErrorCategory(
        'error: RPC failed; HTTP 503 curl 22 The requested URL returned error: 503\n' +
          'fatal: the remote end hung up unexpectedly\n',
      ),
    ).toBe('network');
    expect(detectErrorCategory('fatal: Could not read from remote repository.')).toBe('network');
    expect(
      detectErrorCategory(
        'ssh: connect to host example.com port 22: Connection refused\r\n' +
          'fatal: Could not read from remote repository.\n',
      ),
    ).toBe('network');
    expect(
      detectErrorCategory(
        'ssh: Could not resolve hostname example.invalid: Name or service not known\r\n' +
          'fatal: Could not read from remote repository.\n',
      ),
    ).toBe('network');
  });

  it('should classify TLS and HTTP/2 transport breaks as network errors', () => {
    for (const curlError of [
      'OpenSSL SSL_connect: SSL_ERROR_SYSCALL in connection to github.com:443 ',
      'LibreSSL SSL_connect: SSL_ERROR_SYSCALL in connection to github.com:443 ',
      'OpenSSL SSL_read: error:0A000126:SSL routines::unexpected eof while reading, errno 0',
      'gnutls_handshake() failed: The TLS connection was non-properly terminated.',
      'schannel: failed to receive handshake, SSL/TLS connection failed',
      'GnuTLS recv error (-9): A TLS packet with unexpected length was received.',
      'GnuTLS recv error (-54): Error in the pull function.',
      'schannel: server closed abruptly (missing close_notify)',
      'Error in the HTTP2 framing layer',
    ]) {
      expect(detectErrorCategory(`fatal: unable to access 'https://h/r.git/': ${curlError}`)).toBe(
        'network',
      );
    }
    expect(
      detectErrorCategory(
        'error: RPC failed; curl 92 HTTP/2 stream 5 was not closed cleanly: CANCEL (err 8)\n' +
          'fatal: the remote end hung up unexpectedly\n',
      ),
    ).toBe('network');
    expect(
      detectErrorCategory(
        'error: RPC failed; curl 92 HTTP/2 stream 1 reset by server (error 0x2 INTERNAL_ERROR)\n',
      ),
    ).toBe('network');
  });

  it('should classify ssh server refusals that retrying cannot fix', () => {
    const after = 'fatal: Could not read from remote repository.\n';
    expect(detectErrorCategory(`ERROR: Repository not found.\n${after}`)).toBe('unknown');
    expect(
      detectErrorCategory(
        "remote: ERROR: The project you were looking for could not be found or you don't have " +
          `permission to view it.\n${after}`,
      ),
    ).toBe('unknown');
    expect(detectErrorCategory(`conq: repository does not exist.\n${after}`)).toBe('unknown');
    expect(
      detectErrorCategory(`ERROR: Permission to owner/repo.git denied to someone.\n${after}`),
    ).toBe('auth');
    for (const refusal of [
      'ERROR: The key you are authenticating with has been marked as read only.',
      'remote: You are not allowed to push code to this project.',
      'remote: You are not allowed to download code from this project.',
      'remote: You are not allowed to upload code for this project.',
      'remote: You are not allowed to download code.',
      'remote: You are not allowed to upload code.',
      'remote: This deploy key does not have write access to this project.',
      'remote: You are not allowed to push code to this project.\r',
      'repository access denied. access via a deployment key is read-only.',
      'repository access denied. deployment key is not associated with the requested repository.',
      'conq: repository access denied.',
    ]) {
      expect(detectErrorCategory(`${refusal}\n${after}`), refusal).toBe('auth');
    }
    for (const missing of [
      'remote: A repository for this project does not exist yet.',
      "remote: You can't push code to an archived project.",
      'The requested repository either does not exist or you do not have access. If you believe ' +
        "this repository exists and you have access, make sure you're authenticated.",
      'Repository not found\nThe requested repository does not exist, or you do not have ' +
        'permission to access it.',
      'remote: TF401019: The Git repository with name or identifier repo does not exist or you ' +
        'do not have permissions for the operation you are attempting.',
    ]) {
      expect(detectErrorCategory(`${missing}\n${after}`), missing).toBe('unknown');
    }
  });

  it('should classify the refusals of the Ruby gitlab-shell in older GitLab releases', () => {
    // That gitlab-shell printed the refusal after a `GitLab: ` prefix, without `remote: `.
    const after = 'fatal: Could not read from remote repository.\n';
    for (const refusal of [
      'GitLab: You are not allowed to push code to this project.',
      'GitLab: You are not allowed to download code from this project.',
      'GitLab: You are not allowed to upload code for this project.',
      'GitLab: This deploy key does not have write access to this project.',
    ]) {
      expect(detectErrorCategory(`${refusal}\n${after}`), refusal).toBe('auth');
    }
    for (const missing of [
      'GitLab: The project you were looking for could not be found.',
      'GitLab: A repository for this project does not exist yet.',
      "GitLab: You can't push code to an archived project.",
    ]) {
      expect(detectErrorCategory(`${missing}\n${after}`), missing).toBe('unknown');
    }
  });

  it('should leave a GitLab protected-branch rejection out of the auth category', () => {
    // A pre-receive refusal for one branch: the credentials work, and the push is not retried.
    expect(
      detectErrorCategory(
        'remote: GitLab: You are not allowed to push code to protected branches on this project.\n' +
          ' ! [remote rejected] main -> main (pre-receive hook declined)\n' +
          "error: failed to push some refs to 'gitlab.example:group/project.git'\n",
      ),
    ).toBe('unknown');
  });

  it('should not report a missing repository whose path has a newline as a network error', () => {
    expect(
      detectErrorCategory(
        "fatal: '/tmp/no\nsuch' does not appear to be a git repository\n" +
          'fatal: Could not read from remote repository.\n',
      ),
    ).toBe('unknown');
  });

  it('should read ssh refusal messages only on their own lines', () => {
    // A file named after a message must not change the category of the conflict it is in.
    for (const name of [
      'The project you were looking for could not be found.txt',
      'x does not appear to be a git repository.txt',
      'You are not allowed to push code.txt',
      'repository access denied.txt',
      'GitLab: The project you were looking for could not be found.txt',
      'TF401019: The Git repository with name or identifier x.txt',
    ]) {
      expect(detectErrorCategory(`CONFLICT (content): Merge conflict in ${name}\n`)).toBe(
        'conflict',
      );
    }
  });

  it('should classify HTTP 408 and 429 as network errors', () => {
    for (const status of [408, 429]) {
      expect(
        detectErrorCategory(
          `fatal: unable to access 'https://h/r.git/': The requested URL returned error: ${status}`,
        ),
      ).toBe('network');
    }
  });

  it('should not classify TLS failures that retrying cannot fix as network errors', () => {
    for (const curlError of [
      'SSL certificate problem: unable to get local issuer certificate',
      'gnutls_handshake() failed: An unexpected TLS packet was received.',
    ]) {
      expect(detectErrorCategory(`fatal: unable to access 'https://h/r.git/': ${curlError}`)).toBe(
        'unknown',
      );
    }
  });

  it('should classify HTTP 403 as auth in both curl error forms', () => {
    expect(
      detectErrorCategory(
        "fatal: unable to access 'https://h/r.git/': The requested URL returned error: 403",
      ),
    ).toBe('auth');
    expect(
      detectErrorCategory(
        'error: RPC failed; HTTP 403 curl 22 The requested URL returned error: 403',
      ),
    ).toBe('auth');
  });

  it('should not read connection errors outside Git transport lines as network errors', () => {
    // Output of a local hook, or of a server hook relayed on `remote:` lines.
    expect(
      detectErrorCategory('Error: connect ECONNREFUSED 127.0.0.1:5432 (Connection refused)\n'),
    ).toBe('unknown');
    expect(
      detectErrorCategory(
        'remote: Failed to connect to ci.example.com port 443: Connection refused\n' +
          ' ! [remote rejected] main -> main (pre-receive hook declined)\n',
      ),
    ).toBe('unknown');
  });

  it('should not report a missing repository as a network error', () => {
    // `git fetch <unknown remote name>` and a missing local path print both lines.
    expect(
      detectErrorCategory(
        "fatal: 'nope' does not appear to be a git repository\n" +
          'fatal: Could not read from remote repository.\n',
      ),
    ).toBe('unknown');
  });

  it('should detect conflict errors', () => {
    expect(detectErrorCategory('CONFLICT (content): Merge conflict in file.txt')).toBe('conflict');
    expect(detectErrorCategory('Automatic merge failed; fix conflicts and then commit')).toBe(
      'conflict',
    );
  });

  it('should detect lfs errors', () => {
    expect(detectErrorCategory('LFS: 507 Insufficient Storage')).toBe('lfs');
    expect(detectErrorCategory('smudge filter lfs failed')).toBe('lfs');
  });

  it('should detect permission errors', () => {
    expect(detectErrorCategory("error: cannot lock ref 'refs/heads/main'")).toBe('permission');
    expect(
      detectErrorCategory('fatal: Unable to create /repo/.git/index.lock: Permission denied'),
    ).toBe('permission');
  });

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
    ])('classifies %j as a lock conflict', (stderr) => {
      expect(detectErrorCategory(stderr)).toBe('lock');
    });

    it.each([
      // Other lock-file failures stay where they were.
      ["fatal: Unable to create '/repo/.git/index.lock': Permission denied", 'permission'],
      ["error: cannot lock ref 'refs/heads/main': is at 1111 but expected 2222", 'permission'],
      ['error: could not lock config file /etc/gitconfig: Permission denied', 'unknown'],
      // Section rename/removal gives no reason, so a lock and a permission failure look alike.
      ['error: could not lock config file .git/config', 'unknown'],
      ["error: could not lock '.git/MERGE_MSG': Permission denied", 'unknown'],
      // A lock in the remote repository is not this repository's lock.
      [
        "remote: error: cannot lock ref 'refs/heads/main': Unable to create '/srv/r.git/refs/heads/main.lock': File exists.",
        'permission',
      ],
      ["remote: fatal: Unable to create '/srv/r.git/index.lock': File exists.", 'unknown'],
      // Not a lock file, or not Git's own line.
      ["fatal: Unable to create '/repo/out.txt': File exists.", 'unknown'],
      ["hint: Unable to create '/repo/.git/index.lock': File exists.", 'unknown'],
      ['CONFLICT (content): Merge conflict in index.lock', 'conflict'],
    ])('leaves %j as %s', (stderr, category) => {
      expect(detectErrorCategory(stderr)).toBe(category);
    });
  });

  it('should detect corruption errors', () => {
    expect(detectErrorCategory('fatal: bad object abc123')).toBe('corruption');
    expect(detectErrorCategory('fatal: loose object abc123 is corrupt')).toBe('corruption');
  });

  it('should return unknown for unrecognized errors', () => {
    expect(detectErrorCategory('Some unknown error')).toBe('unknown');
  });
});
