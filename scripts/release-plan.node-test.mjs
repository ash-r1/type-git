import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareVersions, decide } from './release-plan.mjs';

const never = () => assert.fail('the tip is not needed without pending changesets');

test('a commit without changesets publishes a version npm does not have', () => {
  const plan = decide({ pending: false, isTip: never, version: '0.11.9', published: ['0.11.7', '0.11.8'] });
  assert.equal(plan.mode, 'publish');
});

test('an already published version is not published again', () => {
  const plan = decide({ pending: false, isTip: never, version: '0.11.9', published: ['0.11.8', '0.11.9'] });
  assert.equal(plan.mode, 'none');
});

test('an older version is not published after a newer one', () => {
  const plan = decide({ pending: false, isTip: never, version: '0.11.9', published: ['0.11.8', '0.11.10'] });
  assert.equal(plan.mode, 'none');
  assert.match(plan.reason, /0\.11\.10/);
});

test('prerelease versions are ordered as semver orders them', () => {
  const published = ['0.3.0-alpha.1', '0.3.0-beta.0', '0.11.8'];
  assert.equal(decide({ pending: false, isTip: never, version: '0.11.9', published }).mode, 'publish');
  assert.equal(decide({ pending: false, isTip: never, version: '0.12.0-beta.0', published }).mode, 'publish');
  assert.equal(decide({ pending: false, isTip: never, version: '0.3.0-alpha.2', published }).mode, 'none');
});

test('pending changesets update the Release PR only from main tip', () => {
  assert.equal(decide({ pending: true, isTip: () => true, version: '0.11.9', published: [] }).mode, 'version');
  assert.equal(decide({ pending: true, isTip: () => false, version: '0.11.9', published: [] }).mode, 'none');
});

test('a publish-only run ignores pending changesets', () => {
  const plan = decide({ pending: true, isTip: () => true, version: '0.11.9', published: [], publishOnly: true });
  assert.equal(plan.mode, 'none');
});

test('versions compare numerically', () => {
  assert.equal(compareVersions('0.11.10', '0.11.9'), 1);
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
  assert.equal(compareVersions('0.9.0', '0.10.0'), -1);
  assert.equal(compareVersions('1.0.0-rc.1', '1.0.0'), -1);
  assert.equal(compareVersions('1.0.0-alpha.10', '1.0.0-alpha.9'), 1);
  assert.equal(compareVersions('1.0.0-alpha', '1.0.0-alpha.1'), -1);
  assert.equal(compareVersions('1.0.0-alpha.1', '1.0.0-beta'), -1);
  assert.equal(compareVersions('1.0.0-1', '1.0.0-a'), -1);
  assert.throws(() => compareVersions('v1.0.0', '1.0.0'));
});
