// Report whether Git has published a release newer than the audit baseline of record.
//
//   node scripts/git-release-watch.mjs [--ls-remote <file>]
//
// Reads `git ls-remote --tags https://github.com/git/git 'refs/tags/v*'` (or the given file) and
// prints one JSON line: { baseline, latest, newer }. Release candidates and peeled tag lines are
// ignored. The weekly workflow (.github/workflows/git-release-watch.yml) opens or updates a single
// issue when `newer` is true; nothing else is written.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Parse a release version such as 2.56.1; anything else (rc tags included) is undefined. */
export function parseRelease(text) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(text);
  return match ? match.slice(1, 4).map(Number) : undefined;
}

/** Order two release versions: negative, zero or positive. */
export function compareReleases(left, right) {
  for (let index = 0; index < 3; index++) {
    if (left[index] !== right[index]) return left[index] - right[index];
  }
  return 0;
}

/** The newest release named by ls-remote output, or undefined when it names none. */
export function latestRelease(lsRemote) {
  let latest;
  for (const line of lsRemote.split('\n')) {
    const ref = line.split('\t')[1];
    if (!ref?.startsWith('refs/tags/') || ref.endsWith('^{}')) continue;
    const version = parseRelease(ref.slice('refs/tags/'.length));
    if (version && (!latest || compareReleases(version, latest) > 0)) latest = version;
  }
  return latest;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = new URL('../', import.meta.url);
  const inventory = JSON.parse(
    readFileSync(new URL('spec/upstream/command-inventory.json', root), 'utf8'),
  );
  const baseline = parseRelease(inventory.baselines.git);
  if (!baseline) throw new Error(`Unexpected Git baseline: ${inventory.baselines.git}`);
  const file = process.argv.indexOf('--ls-remote');
  let output;
  if (file >= 0) output = readFileSync(process.argv[file + 1], 'utf8');
  else {
    const result = spawnSync(
      'git',
      ['ls-remote', '--tags', 'https://github.com/git/git', 'refs/tags/v*'],
      { encoding: 'utf8' },
    );
    if (result.status !== 0) throw new Error(`git ls-remote failed: ${result.stderr}`);
    output = result.stdout;
  }
  const latest = latestRelease(output);
  if (!latest) throw new Error('git ls-remote named no release tag');
  console.log(
    JSON.stringify({
      baseline: baseline.join('.'),
      latest: latest.join('.'),
      newer: compareReleases(latest, baseline) > 0,
    }),
  );
}
