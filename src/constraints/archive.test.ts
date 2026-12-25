import { describe, expect, it } from 'vitest';
import { archiveFirstPassProblem } from '../commands/archive-first-pass.js';
import { archiveOutputLeavesFormatOpen, validArchiveVirtualFile } from './archive.js';

describe('archive value checks', () => {
  it('reads --add-virtual-file values as archive.c:add_file_cb does', () => {
    for (const value of [
      'a:b',
      'a:',
      'a:b:c',
      '"a":b',
      '"":b',
      '"a\\"b":c',
      '"a\\101":b',
      '"\\t":x',
    ]) {
      expect(validArchiveVirtualFile(value), value).toBe(true);
    }
    // Missing colon, empty file name, unclosed quote, unknown escape, short octal.
    for (const value of [
      '',
      'ab',
      ':b',
      '"a',
      '""',
      '"a"b:c',
      '"a\\q":b',
      '"a\\4":b',
      '"a\\18":b',
    ]) {
      expect(validArchiveVirtualFile(value), value).toBe(false);
    }
  });

  it('decides the -o names that can only mean tar', () => {
    for (const value of ['out', 'out.tar', 'a/b.tar', '.tar', '-', 'x']) {
      expect(archiveOutputLeavesFormatOpen(value), value).toBe(false);
    }
    for (const value of [
      undefined,
      'out.zip',
      'out.tgz',
      'x.tar.gz',
      'out.bogus',
      '../out',
      'x.',
    ]) {
      expect(archiveOutputLeavesFormatOpen(value), String(value)).toBe(true);
    }
  });

  it('refuses what the first archive parser decides with --remote', () => {
    expect(
      archiveFirstPassProblem([['--remote', '.'], ['--no-exec'], { operand: 'HEAD' }]),
    ).toMatch('remote-no-exec');
    expect(archiveFirstPassProblem([['--no-exec'], ['--remote', '.']])).toMatch('remote-no-exec');
    expect(archiveFirstPassProblem([['--remote', '.'], ['--no-exec'], ['--exec', 'x']])).toBe(
      undefined,
    );
    // Since Git 2.56 the server answers a help word with its usage and status 0.
    expect(archiveFirstPassProblem([['-h'], ['--remote', '.']])).toBe(undefined);
    expect(archiveFirstPassProblem([['--help'], ['--remote', '.']])).toBe(undefined);
    expect(archiveFirstPassProblem([['--remote', '.'], ['--no-remote'], ['-h']])).toBe(undefined);
    expect(archiveFirstPassProblem([['--remote', '.'], ['--'], { operand: '-h' }])).toBe(undefined);
    expect(archiveFirstPassProblem([['--no-exec'], ['-h']])).toBe(undefined);
  });
});
