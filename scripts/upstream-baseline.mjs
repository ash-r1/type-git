// The pinned Git baseline shared by the upstream importers. The baseline of record is
// `baselines.git` in spec/upstream/command-inventory.json; a baseline change starts with
// `node scripts/import-command-inventory.mjs <git> <lfs> <cobra> --rebaseline`.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** The Git release that spec/upstream/command-inventory.json pins. */
export async function gitBaseline() {
  const url = new URL('../spec/upstream/command-inventory.json', import.meta.url);
  return JSON.parse(await readFile(url, 'utf8')).baselines.git;
}

/** The release a Git source tree declares in GIT-VERSION-GEN (DEF_VER=v<version>). */
export async function gitSourceVersion(root) {
  const text = await readFile(join(root, 'GIT-VERSION-GEN'), 'utf8');
  const versions = text.split(/\r?\n/).filter((line) => line.startsWith('DEF_VER='));
  if (versions.length !== 1 || !/^DEF_VER=v\d+\.\d+\.\d+$/.test(versions[0])) {
    throw new Error('Cannot read the Git release from GIT-VERSION-GEN');
  }
  return versions[0].slice('DEF_VER=v'.length);
}

/** Return the baseline after checking that `root` is a source tree of that release. */
export async function requireGitSource(root) {
  const expected = await gitBaseline();
  if ((await gitSourceVersion(root)) !== expected) throw new Error(`Expected Git ${expected} source tree`);
  return expected;
}

/** The Git LFS release that spec/upstream/command-inventory.json pins. */
export async function lfsBaseline() {
  const url = new URL('../spec/upstream/command-inventory.json', import.meta.url);
  return JSON.parse(await readFile(url, 'utf8')).baselines.lfs;
}

/** Return the LFS baseline after checking that `root` is a git-lfs source tree of that release. */
export async function requireLfsSource(root) {
  const expected = await lfsBaseline();
  const text = await readFile(join(root, 'config/version.go'), 'utf8');
  if (!text.includes(`Version = "${expected}"`)) throw new Error(`Expected Git LFS ${expected} source tree`);
  return expected;
}
