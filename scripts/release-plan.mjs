// Decide what the Release workflow does for a commit whose CI run succeeded on main
// (.github/workflows/release.yml). Run from a checkout of that commit with HEAD_SHA set; writes
// mode and version to GITHUB_OUTPUT when it is set.
//
//   publish  the commit has no pending changesets and its version is newer than every version on
//            npm: publish it from this commit, even if main has moved on since.
//   version  the commit has pending changesets and is still main's tip: update the Release PR.
//   none     nothing to do (an older or already published version, or main moved on while
//            changesets are pending: the newer commit's own run updates the Release PR).

import { execFileSync } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Compare two `major.minor.patch` versions; prerelease or build suffixes are not supported. */
export function compareVersions(a, b) {
  const parse = (v) => {
    const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(v);
    if (!match) throw new Error(`Unsupported version ${JSON.stringify(v)}`);
    return match.slice(1).map(Number);
  };
  const [x, y] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

/**
 * @param {{ pending: boolean, isTip: () => boolean, version: string, published: string[] }} input
 *   published lists every version of the package on npm.
 * @returns {{ mode: 'publish' | 'version' | 'none', reason: string }}
 */
export function decide({ pending, isTip, version, published }) {
  if (pending) {
    return isTip()
      ? { mode: 'version', reason: 'changesets are pending; updating the Release PR' }
      : { mode: 'none', reason: 'changesets are pending and main moved on; its newer run updates the Release PR' };
  }
  if (published.includes(version)) {
    return { mode: 'none', reason: `${version} is already on npm` };
  }
  const newer = published.filter((v) => /^\d+\.\d+\.\d+$/.test(v) && compareVersions(v, version) > 0);
  if (newer.length > 0) {
    return { mode: 'none', reason: `npm already has newer ${newer.sort(compareVersions).at(-1)}; not publishing older ${version}` };
  }
  return { mode: 'publish', reason: `publishing ${version} from this commit` };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const head = process.env.HEAD_SHA;
  if (!head) throw new Error('HEAD_SHA is not set');
  const pending = readdirSync('.changeset').some((name) => name.endsWith('.md') && name !== 'README.md');
  const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'));
  const run = (file, args) => execFileSync(file, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  const isTip = () => run('git', ['ls-remote', '--exit-code', 'origin', 'refs/heads/main']).split('\t')[0] === head;
  // Without the workflow's auth token; a failed lookup fails the job rather than guessing.
  const published = pending
    ? []
    : [JSON.parse(run('npm', ['view', name, 'versions', '--json', '--userconfig', '/dev/null', '--registry', 'https://registry.npmjs.org']))].flat();
  const { mode, reason } = decide({ pending, isTip, version, published });
  console.log(`${head}: ${mode} (${reason})`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `mode=${mode}\nversion=${version}\n`);
}
