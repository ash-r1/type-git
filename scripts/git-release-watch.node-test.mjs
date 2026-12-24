import assert from 'node:assert/strict';
import test from 'node:test';
import { compareReleases, latestRelease, parseRelease } from './git-release-watch.mjs';

test('release versions ignore release candidates and other tags', () => {
  assert.deepEqual(parseRelease('v2.56.1'), [2, 56, 1]);
  assert.equal(parseRelease('v2.57.0-rc0'), undefined);
  assert.equal(parseRelease('v2.57'), undefined);
  assert.equal(parseRelease('gitgui-0.21.0'), undefined);
});

test('versions compare numerically, not as text', () => {
  assert.ok(compareReleases([2, 100, 0], [2, 99, 9]) > 0);
  assert.ok(compareReleases([2, 56, 1], [2, 56, 10]) < 0);
  assert.equal(compareReleases([2, 56, 1], [2, 56, 1]), 0);
});

test('the latest release skips peeled lines and release candidates', () => {
  const output = [
    'a\trefs/tags/v2.56.0',
    'b\trefs/tags/v2.56.0^{}',
    'c\trefs/tags/v2.56.1',
    'd\trefs/tags/v2.57.0-rc2',
    'e\trefs/tags/v2.9.5',
    '',
  ].join('\n');
  assert.deepEqual(latestRelease(output), [2, 56, 1]);
  assert.equal(latestRelease('a\trefs/tags/v2.57.0-rc0\n'), undefined);
});
