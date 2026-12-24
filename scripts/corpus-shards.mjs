// Split the corpus checks into shards of similar run time (scripts/corpus-check.mjs --shard).

/** The timing key of a check: the script and its arguments, without the Git release. */
export const timingKey = (check) => [check.script, ...check.args].join(' ');

/**
 * Assign each check to one of `count` shards so that the longest shard is short: the checks are
 * taken longest first and each goes to the shard with the least time so far (ties go to the
 * lower shard). A check without a recorded time counts as the median recorded time. The result
 * depends only on the checks, the times and the count, so every shard job computes the same
 * split. Returns, for each shard, the checks in plan order.
 */
export function assignShards(checks, seconds, count) {
  if (!Number.isInteger(count) || count < 1) throw new Error(`Bad shard count ${count}`);
  const known = Object.values(seconds).sort((a, b) => a - b);
  const fallback = known.length ? known[Math.floor(known.length / 2)] : 1;
  const time = (check) => seconds[timingKey(check)] ?? fallback;
  const order = checks.map((check, index) => ({ check, index, time: time(check) }));
  order.sort((a, b) => b.time - a.time || a.index - b.index);
  const totals = Array(count).fill(0);
  const members = Array.from({ length: count }, () => []);
  for (const entry of order) {
    let target = 0;
    for (let shard = 1; shard < count; shard++) if (totals[shard] < totals[target]) target = shard;
    totals[target] += entry.time;
    members[target].push(entry);
  }
  return members.map((entries) => entries.sort((a, b) => a.index - b.index).map((entry) => entry.check));
}
