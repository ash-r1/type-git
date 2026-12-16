import { spawnSync } from 'node:child_process';

/** A `major.minor.patch` triple read from a `--version` line. */
export type VersionTriple = readonly [major: number, minor: number, patch: number];

/** Read the first `X.Y[.Z]` triple from a version line, or undefined when there is none. */
export function parseVersionTriple(text: string): VersionTriple | undefined {
  const match = /(\d+)\.(\d+)(?:\.(\d+))?/.exec(text);
  if (!match) {
    return undefined;
  }
  return [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)];
}

/** True when `version` is at least `major.minor.patch`; an unknown version is never new enough. */
export function versionAtLeast(
  version: VersionTriple | undefined,
  major: number,
  minor: number,
  patch = 0,
): boolean {
  if (!version) {
    return false;
  }
  const [a, b, c] = version;
  return a !== major ? a > major : b !== minor ? b > minor : c >= patch;
}

const probe = (args: string[]): VersionTriple | undefined => {
  const result = spawnSync('git', args, { encoding: 'utf8', timeout: 10000 });
  return result.status === 0 ? parseVersionTriple(result.stdout) : undefined;
};

/** The version of the `git` on PATH that the real-Git tests run, e.g. `[2, 43, 0]`. */
export const gitVersion: VersionTriple | undefined = probe(['version']);

/** The version of `git lfs` on PATH, or undefined when Git LFS is not installed. */
export const lfsVersion: VersionTriple | undefined = probe(['lfs', 'version']);

/**
 * True when the installed Git is at least `major.minor.patch`. Tests that compare a grammar or
 * behaviour against the installed Git gate on the release that introduced that behaviour, so the
 * suite holds on every supported Git rather than only on the legacy and the newest one.
 */
export function gitAtLeast(major: number, minor: number, patch = 0): boolean {
  return versionAtLeast(gitVersion, major, minor, patch);
}

/** True when the installed Git LFS is at least `major.minor.patch` (false without Git LFS). */
export function lfsAtLeast(major: number, minor: number, patch = 0): boolean {
  return versionAtLeast(lfsVersion, major, minor, patch);
}
