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
  it('reads a quoted lock reason with bytes that are not valid UTF-8 as one U+FFFD', () => {
    // core.quotePath=false: the newline makes Git quote the reason, the bytes E2 82 stay raw
    // (read with spawnBytes as U+DCE2 U+DC82).
    const stdout = [
      'worktree /r/l',
      'HEAD 0000000000000000000000000000000000000000',
      'detached',
      'locked "a\uDCE2\uDC82\\nb"',
      '',
    ].join('\n');
    expect(parseWorktreeList(stdout)[0]?.lockReason).toBe('a\uFFFD\nb');
  });

  it('reads the lines before HEAD or bare as the path, which Git prints unquoted', () => {
    const oid = 'a'.repeat(40);
    const stdout =
      `worktree /w/new\n\nline\nbranch x\nHEAD 1234\nHEAD ${oid}\nbranch refs/heads/a\n\n` +
      `worktree /w/b\nHEAD ${oid}\ndetached\n`;
    expect(parseWorktreeList(stdout).map((worktree) => worktree.path)).toEqual([
      '/w/new\n\nline\nbranch x\nHEAD 1234',
      '/w/b',
    ]);
    expect(() => parseWorktreeList('worktree /w/cut\n')).toThrow(/no HEAD or bare line/);
  });

  it('should parse worktree list --porcelain output', () => {
    const stdout = `worktree /path/to/main
HEAD abc1230000000000000000000000000000000000
branch refs/heads/main

worktree /path/to/feature
HEAD def4560000000000000000000000000000000000
branch refs/heads/feature
locked

worktree /path/to/detached
HEAD 7890000000000000000000000000000000000000
detached
`;

    const worktrees = parseWorktreeList(stdout);
    expect(worktrees).toHaveLength(3);

    expect(worktrees[0]).toEqual({
      path: '/path/to/main',
      head: 'abc1230000000000000000000000000000000000',
      branch: 'refs/heads/main',
      locked: false,
      prunable: false,
    });

    expect(worktrees[1]).toEqual({
      path: '/path/to/feature',
      head: 'def4560000000000000000000000000000000000',
      branch: 'refs/heads/feature',
      locked: true,
      prunable: false,
    });

    expect(worktrees[2]).toEqual({
      path: '/path/to/detached',
      head: '7890000000000000000000000000000000000000',
      branch: undefined,
      locked: false,
      prunable: false,
    });
  });
});

describe('parseWorktreeList reasons and the bare entry', () => {
  it('reads the lock and prune reasons and leaves out the bare entry', () => {
    // git worktree list --porcelain of a bare repository (Git 2.55)
    const stdout = [
      'worktree /r/b.git',
      'bare',
      '',
      'worktree /r/l',
      'HEAD 0000000000000000000000000000000000000000',
      'branch refs/heads/l',
      'locked "on usb\\ndrive \\"a\\""',
      '',
      'worktree /r/m',
      'HEAD abc1230000000000000000000000000000000000',
      'detached',
      'locked',
      'prunable gitdir file points to non-existent location',
      '',
    ].join('\n');
    expect(parseWorktreeList(stdout)).toEqual([
      {
        path: '/r/l',
        head: '0000000000000000000000000000000000000000',
        branch: 'refs/heads/l',
        locked: true,
        lockReason: 'on usb\ndrive "a"',
        prunable: false,
      },
      {
        path: '/r/m',
        head: 'abc1230000000000000000000000000000000000',
        branch: undefined,
        locked: true,
        prunable: true,
        prunableReason: 'gitdir file points to non-existent location',
      },
    ]);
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

  it('should not classify an ssh host key OpenSSH refuses as a network or auth error', () => {
    // OpenSSH 9.6 output (lines end in CRLF): unknown key with strict checking, changed key, and
    // unknown key with the default `StrictHostKeyChecking=ask` and no terminal.
    for (const stderr of [
      'No ED25519 host key is known for [127.0.0.1]:2222 and you have requested strict checking.\r\n' +
        'Host key verification failed.\r\n' +
        'fatal: Could not read from remote repository.\n\n' +
        'Please make sure you have the correct access rights\nand the repository exists.\n',
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\r\n' +
        '@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @\r\n' +
        '@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\r\n' +
        'Host key for [127.0.0.1]:2222 has changed and you have requested strict checking.\r\n' +
        'Host key verification failed.\r\n' +
        'fatal: Could not read from remote repository.\n',
      'Host key verification failed.\nfatal: Could not read from remote repository.\n',
    ]) {
      expect(detectErrorCategory(stderr)).toBe('unknown');
    }
    // The words alone in hook output are not ssh's refusal.
    expect(
      detectErrorCategory(
        'remote: Host key verification failed.\nerror: failed to push some refs\n',
      ),
    ).toBe('unknown');
  });

  it('should classify an ssh connection that breaks off mid-transfer as a network error', () => {
    for (const stderr of [
      // The server closed the connection (OpenSSH 9.6, Git 2.43): clone/fetch and push.
      "Cloning into 'c'...\nConnection to 127.0.0.1 closed by remote host.\r\n" +
        'fetch-pack: unexpected disconnect while reading sideband packet\n' +
        'fatal: early EOF\nfatal: fetch-pack: invalid index-pack output\n',
      'Connection to 127.0.0.1 closed by remote host.\r\n' +
        'send-pack: unexpected disconnect while reading sideband packet\n' +
        'fatal: the remote end hung up unexpectedly\n',
      // The server stopped answering keepalives (ServerAliveInterval).
      'Timeout, server 127.0.0.1 not responding.\r\n' +
        'fetch-pack: unexpected disconnect while reading sideband packet\n' +
        'fatal: early EOF\n',
      'client_loop: send disconnect: Broken pipe\r\nfatal: early EOF\n',
      'Read from remote host example.com: Connection reset by peer\r\nfatal: early EOF\n',
      'packet_write_wait: Connection to 192.0.2.1 port 22: Broken pipe\r\nfatal: early EOF\n',
      // Git's own line, without the ssh line (a proxy command or another ssh client).
      'fetch-pack: unexpected disconnect while reading sideband packet\nfatal: early EOF\n',
    ]) {
      expect(detectErrorCategory(stderr)).toBe('network');
    }
    expect(
      detectErrorCategory(
        'remote: Connection to db closed by remote host.\nerror: hook declined\n',
      ),
    ).toBe('unknown');
    // Git 2.43 prints the sideband line after an HTTP status on push too (here 413 and 500).
    for (const status of ['413', '500']) {
      expect(
        detectErrorCategory(
          `error: RPC failed; HTTP ${status} curl 22 The requested URL returned error: ${status}\n` +
            'send-pack: unexpected disconnect while reading sideband packet\n' +
            'fatal: the remote end hung up unexpectedly\n',
        ),
      ).toBe('unknown');
    }
  });

  it('should classify git-lfs transfer failures by what broke', () => {
    const oid = 'f3999ee7afd7381d2e04b55b6ca5436c0e296ac8ee341dcb8160b1f4eb2b6059';
    // git-lfs 3.8.1 output against a local LFS server that drops the connection or is not there.
    for (const stderr of [
      `LFS: Put "http://127.0.0.1:43169/obj/${oid}": write tcp 127.0.0.1:34670->127.0.0.1:43169: write: connection reset by peer\n`,
      `cannot write data to temporary file "/r/.git/lfs/incomplete/${oid}.part": LFS: unexpected EOF\n` +
        "Failed to fetch some objects from 'http://127.0.0.1:43169/lfs'\n",
      'batch response: Post "https://127.0.0.1/r.git/info/lfs/objects/batch": dial tcp 127.0.0.1:443: connect: connection refused\n' +
        "Failed to fetch some objects from 'https://127.0.0.1/r.git/info/lfs'\n",
      `LFS: Put "http://127.0.0.1:45849/objects/${oid}": set tcp 127.0.0.1:45716: use of closed network connection\n`,
      `LFS: Put "http://127.0.0.1:45849/objects/${oid}": EOF\n`,
      `cannot write data to tempfile "/r/.git/lfs/incomplete/${oid}": LFS: unexpected EOF\n`,
      `LFS: Put "http://h/objects/${oid}": write tcp 10.0.0.2:50000->10.0.0.1:443: wsasend: An existing connection was forcibly closed by the remote host.\n`,
      'batch request: ssh: connect to host example.com port 22: Connection refused: exit status 255\n',
    ]) {
      expect(detectErrorCategory(stderr)).toBe('network');
    }
    // A full server (a 507 for an upload or for one object of a batch) and corrupted content.
    for (const stderr of [
      `LFS: Insufficient server storage: http://127.0.0.1:46277/obj/${oid}\n`,
      `[${oid}] Insufficient Storage: [507] Insufficient Storage\n`,
      `[${oid}] Repository quota exceeded: [507] Repository quota exceeded\n`,
      `expected OID ${oid}, got 70ff3746fef0f655797a4b67519cd47128158c55341687737f86c86107b41a65 after 314572800 bytes written\n` +
        "Failed to fetch some objects from 'http://127.0.0.1:43169/lfs'\n",
    ]) {
      expect(detectErrorCategory(stderr)).toBe('lfs');
    }
    // An ssh host key git-lfs could not verify stays out of network, as for Git itself.
    expect(
      detectErrorCategory(
        'batch request: Host key for [127.0.0.1]:2222 has changed and you have requested strict checking.\n' +
          'Host key verification failed.: exit status 255\n' +
          "Failed to fetch some objects from 'https://127.0.0.1/r.git/info/lfs'\n",
      ),
    ).toBe('unknown');
    // The same words in hook output do not count.
    expect(
      detectErrorCategory(
        'remote: LFS: upstream connection refused\nerror: failed to push some refs\n',
      ),
    ).toBe('unknown');
  });

  it('should classify PuTTY plink failures like the OpenSSH ones', () => {
    // plink 0.81 with -batch (Git's plink variant), against OpenSSH 9.6 sshd.
    const tail =
      'fatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.\n';
    for (const stderr of [
      'The host key is not cached for this server:\n  127.0.0.1 (port 2222)\n' +
        'Connection abandoned.\nFATAL ERROR: Cannot confirm a host key in batch mode\n' +
        tail,
      'WARNING - POTENTIAL SECURITY BREACH!\nThe host key does not match the one Plink has cached for\n' +
        'Connection abandoned.\nFATAL ERROR: Cannot confirm a host key in batch mode\n' +
        tail,
    ]) {
      expect(detectErrorCategory(stderr)).toBe('unknown');
    }
    expect(
      detectErrorCategory(
        'Server refused our key\r\n' +
          'FATAL ERROR: No supported authentication methods available (server sent: publickey)\n' +
          tail,
      ),
    ).toBe('auth');
    for (const refusal of [
      'Cannot confirm a weak crypto primitive in batch mode',
      'Cannot confirm a weak cached host key in batch mode',
    ]) {
      expect(detectErrorCategory(`Connection abandoned.\nFATAL ERROR: ${refusal}\n${tail}`)).toBe(
        'unknown',
      );
    }
    expect(detectErrorCategory(`Connection abandoned.\n${tail}`)).toBe('unknown');
    expect(
      detectErrorCategory(`FATAL ERROR: Cannot answer interactive prompts in batch mode\n${tail}`),
    ).toBe('auth');
    expect(detectErrorCategory(`FATAL ERROR: Connection refused\n${tail}`)).toBe('network');
    expect(
      detectErrorCategory(
        "Cloning into 'c'...\nFATAL ERROR: Remote side unexpectedly closed network connection\n" +
          'fatal: early EOF\nfatal: fetch-pack: invalid index-pack output\n',
      ),
    ).toBe('network');
  });

  it('should not classify an ssh ControlPath that is too long as a network error', () => {
    // OpenSSH 10.5 on macOS.
    expect(
      detectErrorCategory(
        "Cloning into '/tmp/c'...\n" +
          "ControlPath too long ('/var/folders/td/x/T/type-git-ssh-real-zJuMkM/cm-07f1a27d33cb6288988ce574a95abb83ef1f0f72' >= 104 bytes)\r\n" +
          'fatal: Could not read from remote repository.\n',
      ),
    ).toBe('unknown');
  });

  it('should classify a damaged object in a pack the server sent as corruption', () => {
    expect(
      detectErrorCategory(
        "Cloning into 'cc'...\nerror: inflate: data stream error (incorrect header check)\n" +
          'fatal: pack has bad object at offset 659723: inflate returned -3\n' +
          'fatal: fetch-pack: invalid index-pack output\n',
      ),
    ).toBe('corruption');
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
    // A line after a progress update ending in a bare \r: `^` with the m flag starts there too.
    expect(
      detectErrorCategory("Receiving objects:  50% (1/2)\rerror: cannot lock ref 'refs/heads/x'"),
    ).toBe('permission');
    expect(
      detectErrorCategory('fatal: Unable to create /repo/.git/index.lock: Permission denied'),
    ).toBe('permission');
  });

  it('should classify a credential Git may not ask for as auth', () => {
    // Git 2.56 with credential.interactive=false, for a server that answers 401: alone (ls-remote)
    // and before the lazy fetch line of a partial clone.
    for (const stderr of [
      'fatal: unable to get password from user\n',
      'fatal: unable to get password from user\n' +
        'fatal: could not fetch 9f658bc95815cd52d9d6296309f0d8ca0d356bd2 from promisor remote\n',
    ]) {
      expect(detectErrorCategory(stderr)).toBe('auth');
    }
  });

  it('should keep a failed lazy fetch of a partial clone in its transfer category', () => {
    // Git 2.43 and 2.56 in a blob:none clone whose promisor remote refuses the connection, breaks
    // off the transfer, or asks for credentials that cannot be prompted for.
    const tail =
      'fatal: could not fetch 9f658bc95815cd52d9d6296309f0d8ca0d356bd2 from promisor remote\n';
    expect(
      detectErrorCategory(
        "fatal: unable to access 'http://127.0.0.1:43059/repo.git/': Failed to connect to " +
          `127.0.0.1 port 43059 after 0 ms: Couldn't connect to server\n${tail}`,
      ),
    ).toBe('network');
    expect(
      detectErrorCategory(
        'error: RPC failed; curl 18 transfer closed with outstanding read data remaining\n' +
          `fatal: protocol error: bad pack header\n${tail}`,
      ),
    ).toBe('network');
    expect(
      detectErrorCategory(
        `fatal: could not read Username for 'http://127.0.0.1:43059': terminal prompts disabled\n${tail}`,
      ),
    ).toBe('auth');
  });

  it('should detect corruption errors', () => {
    expect(detectErrorCategory('fatal: bad object abc123')).toBe('corruption');
    expect(detectErrorCategory('fatal: loose object abc123 is corrupt')).toBe('corruption');
  });

  it('should classify a damaged or missing object that the repository names as corruption', () => {
    // Real output of Git 2.25, 2.43 and 2.56 in a repository with a truncated loose commit, or
    // with a blob of HEAD's tree deleted.
    const oid = 'ef6abf5ac433fb36401068b985e442130c0ee2e6';
    for (const stderr of [
      `error: header for ${oid} too long, exceeds 32 bytes\nfatal: not a valid branch point: '${oid}'\n`,
      `error: header for ${oid} too long, exceeds 32 bytes\nfatal: Could not parse object '${oid}'.\n`,
      `error: unable to unpack ${oid} header\nerror: unable to unpack ${oid} header\n`,
      `fatal: unable to read ${oid}\n`,
      `error: unable to read sha1 file of b (${oid})\nfatal: Could not reset index file to revision 'HEAD'.\n`,
      `fatal: missing blob object '${oid}'\n`,
      `error: refs/heads/main: invalid sha1 pointer ${oid}\nerror: HEAD: invalid sha1 pointer ${oid}\n`,
    ]) {
      expect(detectErrorCategory(stderr), stderr).toBe('corruption');
    }
  });

  it('leaves the failures of a full object ID that does not exist as before', () => {
    // Git prints the same for an object ID that was never in the repository and for one that a
    // ref names but that is gone, so these keep their earlier categories (Git 2.25 to 2.56).
    const oid = '1234567890abcdef1234567890abcdef12345678';
    expect(detectErrorCategory(`fatal: bad object ${oid}\n`)).toBe('corruption');
    for (const stderr of [
      `fatal: Not a valid object name ${oid}\n`,
      `fatal: not a valid branch point: '${oid}'\n`,
      `fatal: Could not parse object '${oid}'.\n`,
      `fatal: reference is not a tree: ${oid}\n`,
      `fatal: unable to read tree (${oid})\n`,
      `fatal: Not a valid commit name ${oid}\n`,
    ]) {
      expect(detectErrorCategory(stderr), stderr).toBe('unknown');
    }
  });

  it('should return unknown for unrecognized errors', () => {
    expect(detectErrorCategory('Some unknown error')).toBe('unknown');
  });
});
