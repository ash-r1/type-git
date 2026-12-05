import { describe, expect, it } from 'vitest';
import { parseLfsTrackList, parseLfsTrackListJson } from './lfs-output.js';

describe('parseLfsTrackList', () => {
  it('reads tracked patterns, lockable markers and sources as git-lfs prints them', () => {
    const stdout = [
      'Listing tracked patterns',
      '    *.bin (.gitattributes)',
      '    *.psd [lockable] (.gitattributes)',
      '    assets/*.png (sub dir/.gitattributes)',
      '    sub dir/*.png (sub dir/.gitattributes)',
      '    sub dir/*.psd [lockable] (sub dir/.gitattributes)',
      'Listing excluded patterns',
      '    *.txt (.gitattributes)',
      '',
    ].join('\n');
    expect(parseLfsTrackList(stdout)).toEqual([
      { pattern: '*.bin', source: '.gitattributes', lockable: false },
      { pattern: '*.psd', source: '.gitattributes', lockable: true },
      { pattern: 'assets/*.png', source: 'sub dir/.gitattributes', lockable: false },
      { pattern: 'sub dir/*.png', source: 'sub dir/.gitattributes', lockable: false },
      { pattern: 'sub dir/*.psd', source: 'sub dir/.gitattributes', lockable: true },
    ]);
  });

  it('finds the source when the directory or pattern holds " (" (as git-lfs 3.4 prints them)', () => {
    const stdout = [
      'Listing tracked patterns',
      '    d (x)/a[[:space:]](b).png (d (x)/.gitattributes)',
      '    d (x)/*.psd [lockable] (d (x)/.gitattributes)',
      '    c[[:space:]](d).bin (.gitattributes)',
      'Listing excluded patterns',
      '',
    ].join('\n');
    expect(parseLfsTrackList(stdout)).toEqual([
      { pattern: 'd (x)/a[[:space:]](b).png', source: 'd (x)/.gitattributes', lockable: false },
      { pattern: 'd (x)/*.psd', source: 'd (x)/.gitattributes', lockable: true },
      { pattern: 'c[[:space:]](d).bin', source: '.gitattributes', lockable: false },
    ]);
  });

  it('tells sections apart by position, so translated headers parse the same', () => {
    const stdout =
      'Verfolgte Muster\n    *.bin (.gitattributes)\nAusgeschlossene Muster\n    *.txt (.gitattributes)\n';
    expect(parseLfsTrackList(stdout)).toEqual([
      { pattern: '*.bin', source: '.gitattributes', lockable: false },
    ]);
  });

  it('accepts CRLF line endings and an empty listing', () => {
    expect(
      parseLfsTrackList(
        'Listing tracked patterns\r\n    *.bin (.gitattributes)\r\nListing excluded patterns\r\n',
      ),
    ).toEqual([{ pattern: '*.bin', source: '.gitattributes', lockable: false }]);
    expect(parseLfsTrackList('Listing tracked patterns\nListing excluded patterns\n')).toEqual([]);
  });
});

describe('parseLfsTrackListJson', () => {
  it('keeps tracked and lockable-only patterns and drops excluded ones', () => {
    // Shape printed by `git lfs track --json` (git-lfs 3.4.1).
    const stdout = JSON.stringify({
      patterns: [
        { pattern: 'd (x)/*.psd', source: 'd (x)/.gitattributes', lockable: true, tracked: true },
        { pattern: 'a [lockable]', source: '.gitattributes', lockable: false, tracked: true },
        // `*.txt lockable` without filter=lfs: the text listing prints it as tracked.
        { pattern: '*.txt', source: '.gitattributes', lockable: true, tracked: false },
        { pattern: '*.y', source: '.gitattributes', lockable: false, tracked: false },
      ],
    });
    expect(parseLfsTrackListJson(stdout)).toEqual([
      { pattern: 'd (x)/*.psd', source: 'd (x)/.gitattributes', lockable: true },
      { pattern: 'a [lockable]', source: '.gitattributes', lockable: false },
      { pattern: '*.txt', source: '.gitattributes', lockable: true },
    ]);
  });

  it('accepts an empty or null list and rejects malformed entries', () => {
    expect(parseLfsTrackListJson('{"patterns":[]}')).toEqual([]);
    expect(parseLfsTrackListJson('{"patterns":null}')).toEqual([]);
    expect(() => parseLfsTrackListJson('{"patterns":[{"pattern":1}]}')).toThrow(
      'Invalid Git LFS track entry',
    );
    expect(() => parseLfsTrackListJson('not json')).toThrow('Invalid Git LFS JSON');
  });
});
