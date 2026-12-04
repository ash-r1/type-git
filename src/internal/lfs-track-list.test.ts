import { describe, expect, it } from 'vitest';
import { parseLfsTrackList } from './lfs-output.js';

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
