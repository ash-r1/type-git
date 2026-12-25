/** Regex for the `git --version` output. */
const GIT_VERSION_OUTPUT_REGEX = /git version (\S+)/;

/** The version in `git --version` output ("git version X.Y.Z"), or the trimmed output. */
export function gitVersionFromOutput(stdout: string): string {
  return stdout.match(GIT_VERSION_OUTPUT_REGEX)?.[1] ?? stdout.trim();
}

/**
 * Regex for parsing version strings
 */
const VERSION_REGEX = /^(\d+)\.(\d+)\.(\d+)/;

/**
 * Parse a version string into an array of numbers
 * Handles formats like "2.30.0", "2.30.0.windows.1", "2.30.0-rc0"
 *
 * @param version - Version string to parse
 * @returns Tuple of [major, minor, patch] version numbers. Returns [0, 0, 0] for malformed versions.
 */
export function parseVersion(version: string): [number, number, number] {
  // Extract the semantic version part (e.g., "2.30.0" from "2.30.0.windows.1")
  const match = version.match(VERSION_REGEX);
  if (!match) {
    return [0, 0, 0];
  }
  return [
    Number.parseInt(match[1] as string, 10),
    Number.parseInt(match[2] as string, 10),
    Number.parseInt(match[3] as string, 10),
  ];
}

/**
 * Compare two version strings
 *
 * @param a - First version string
 * @param b - Second version string
 * @returns negative if a < b, 0 if a == b, positive if a > b
 */
export function compareVersions(a: string, b: string): number {
  const [aMajor, aMinor, aPatch] = parseVersion(a);
  const [bMajor, bMinor, bPatch] = parseVersion(b);

  if (aMajor !== bMajor) {
    return aMajor - bMajor;
  }
  if (aMinor !== bMinor) {
    return aMinor - bMinor;
  }
  return aPatch - bPatch;
}
