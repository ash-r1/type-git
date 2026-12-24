import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { assignShards, timingKey } from './corpus-shards.mjs';

const check = (script, args = ['--check']) => ({ script, git: '2.56.1', args });

test('every check lands in exactly one shard, in plan order', () => {
  const checks = ['a', 'b', 'c', 'd', 'e'].map((name) => check(`${name}-corpus.mjs`));
  const shards = assignShards(checks, { 'b-corpus.mjs --check': 50, 'd-corpus.mjs --check': 10 }, 3);
  assert.equal(shards.length, 3);
  assert.deepEqual(shards.flat().sort((x, y) => x.script.localeCompare(y.script)), checks);
  for (const shard of shards) {
    assert.deepEqual(shard, [...shard].sort((x, y) => checks.indexOf(x) - checks.indexOf(y)));
  }
});

test('the longest checks are spread over the shards', () => {
  const seconds = { 'a.mjs --check': 400, 'b.mjs --check': 400, 'c.mjs --check': 100, 'd.mjs --check': 100 };
  const shards = assignShards(Object.keys(seconds).map((key) => check(key.split(' ')[0])), seconds, 2);
  const totals = shards.map((shard) => shard.reduce((sum, c) => sum + seconds[timingKey(c)], 0));
  assert.deepEqual(totals, [500, 500]);
});

test('variants of one script are timed separately', () => {
  assert.notEqual(timingKey(check('x.mjs', ['--a', '--check'])), timingKey(check('x.mjs')));
});

test('the recorded times keep the six shards within ten percent of the ideal', () => {
  const { seconds } = JSON.parse(readFileSync(new URL('corpus-timings.json', import.meta.url), 'utf8'));
  const checks = Object.keys(seconds).map((key) => {
    const [script, ...args] = key.split(' ');
    return check(script, args);
  });
  const shards = assignShards(checks, seconds, 6);
  const totals = shards.map((shard) => shard.reduce((sum, c) => sum + seconds[timingKey(c)], 0));
  const ideal = Math.max(Object.values(seconds).reduce((a, b) => a + b, 0) / 6, ...Object.values(seconds));
  assert.ok(Math.max(...totals) <= ideal * 1.1, `shard totals ${totals.join(', ')} against ${ideal}`);
});
