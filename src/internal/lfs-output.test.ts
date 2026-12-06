import { describe, expect, it } from 'vitest';
import { lfsIncludePattern, parseLfsRefObjectsJson, parseLfsVersion } from './lfs-output.js';

describe('lfsIncludePattern', () => {
  // lfs-real.test.ts fetches tricky paths through these patterns with a real git-lfs.
  it.each([
    ['a.bin', '/a.bin'],
    ['sub/a.bin', '/sub/a.bin'],
    ['we*ird[1].bin', '/we[*]ird[[]1].bin'],
    ['q?.bin', '/q[?].bin'],
    ['back\\slash.bin', '/back\\\\slash.bin'],
    ['c,d.bin', '/c?d.bin'],
    ['#h.bin', '/#h.bin'],
    ['!x.bin', '/!x.bin'],
    ['sp ace.bin', '/sp ace.bin'],
    ['trail.bin ', '/trail.bin[ ]'],
    ['tab.bin\t', '/tab.bin[\t]'],
    ['nel.bin\u0085', '/nel.bin[\u0085]'],
    ['a, .bin  ', '/a? .bin [ ]'],
  ])('anchors and escapes %j', (path, pattern) => {
    expect(lfsIncludePattern(path)).toBe(pattern);
  });
});

describe('parseLfsVersion', () => {
  it('returns the version number of git lfs version', () => {
    expect(parseLfsVersion('git-lfs/3.4.1 (GitHub; linux amd64; go 1.22.2)\n')).toBe('3.4.1');
    expect(parseLfsVersion('git-lfs/3.6.0 (GitHub; darwin arm64; go 1.23.3; git 2.47)\n')).toBe(
      '3.6.0',
    );
  });

  it('falls back to the trimmed output', () => {
    expect(parseLfsVersion(' unexpected \n')).toBe('unexpected');
  });
});

describe('parseLfsRefObjectsJson', () => {
  it('keeps whether each object is stored locally', () => {
    const oid = 'a'.repeat(64);
    const stdout = JSON.stringify({
      files: [{ name: 'a.bin', size: 3, checkout: false, downloaded: true, oid }],
    });
    expect(parseLfsRefObjectsJson(stdout)).toEqual([
      { path: 'a.bin', oid, size: 3, downloaded: true },
    ]);
    expect(parseLfsRefObjectsJson('{"files":null}')).toEqual([]);
  });

  it('rejects an entry without downloaded', () => {
    const stdout = JSON.stringify({
      files: [{ name: 'a.bin', size: 3, checkout: false, oid: 'a'.repeat(64) }],
    });
    expect(() => parseLfsRefObjectsJson(stdout)).toThrow('Invalid Git LFS file entry');
  });
});
