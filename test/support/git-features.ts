/**
 * Optional parts of the Git build that some real-Git tests need, read from the selected `git`.
 *
 * A Git built from source can leave out HTTP (`NO_CURL=1`: no `git-remote-http`) and the Perl
 * front ends (`NO_PERL=1`: `git-send-email`, `git-svn`, `git-archimport`, `git-cvs*`,
 * `git-instaweb` and others become a stub that only reports the missing support; `NO_PYTHON=1`
 * does the same for `git-p4`). The tests that need one of them are skipped, with the reason, only
 * after the build is seen to lack it. In CI (`CI=true`, which GitHub Actions sets) or with
 * `TYPE_GIT_REQUIRE_NATIVE_FEATURES=true`, a missing part fails the test instead: every CI job
 * installs a Git that has them, so a skip there would hide a broken setup.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { it } from 'vitest';

const REQUIRED =
  process.env.CI === 'true' || process.env.TYPE_GIT_REQUIRE_NATIVE_FEATURES === 'true';

const EXEC_PATH = (() => {
  const result = spawnSync('git', ['--exec-path'], { encoding: 'utf8', timeout: 10000 });
  return result.status === 0 ? result.stdout.trim() : undefined;
})();

/** Git's unimplemented.sh: `git was built without support for $(basename $0) (NO_PERL=1).` */
const STUB = /git was built without support for .*\((NO_[A-Z]+)=1\)/;

/** Why `git-<program>` cannot run in this build, or undefined when nothing says so. */
function stubReason(program: string): string | undefined {
  if (EXEC_PATH === undefined) {
    return undefined;
  }
  let text: string;
  try {
    text = readFileSync(join(EXEC_PATH, `git-${program}`), 'utf8');
  } catch {
    // Not installed at all: the tests' own probes report that. (A binary reads without error and
    // simply does not match.)
    return undefined;
  }
  const flag = STUB.exec(text)?.[1];
  return flag === undefined
    ? undefined
    : `the selected Git was built with ${flag}=1, so git-${program} is a stub`;
}

function httpReason(): string | undefined {
  if (EXEC_PATH === undefined) {
    return undefined;
  }
  // Git runs `git remote-http` like any other command: from its exec path first, then from PATH,
  // where an empty entry is the current directory.
  const dirs = [
    EXEC_PATH,
    ...(process.env.PATH ?? '').split(delimiter).map((dir) => (dir === '' ? '.' : dir)),
  ];
  return dirs.some((dir) =>
    ['git-remote-http', 'git-remote-http.exe'].some((name) => existsSync(join(dir, name))),
  )
    ? undefined
    : 'the selected Git was built without HTTP support (NO_CURL=1: no git-remote-http in git --exec-path or PATH)';
}

/** `'http'`, or a front end that a Git build may replace with a stub (`{ program: 'svn' }`). */
export type GitFeature = 'http' | { readonly program: string };

function featureReason(feature: GitFeature): string | undefined {
  return feature === 'http' ? httpReason() : stubReason(feature.program);
}

function requiredMessage(what: string, reason: string): string {
  return `${what} must run here (CI=true or TYPE_GIT_REQUIRE_NATIVE_FEATURES=true), but ${reason}`;
}

/**
 * For a test file's top level: whether the selected Git lacks `feature`, so that the tests named by
 * `what` should be skipped. Logs the reason when it does. In CI or with
 * `TYPE_GIT_REQUIRE_NATIVE_FEATURES=true` it also adds one failing test that gives the reason, so
 * the file's other tests still run and the missing part is reported once.
 */
export function lacksGitFeature(feature: GitFeature, what: string): boolean {
  const reason = featureReason(feature);
  if (reason === undefined) {
    return false;
  }
  if (REQUIRED) {
    it(`needs a Git build that can run ${what}`, () => {
      throw new Error(requiredMessage(what, reason));
    });
  } else {
    console.warn(`Skipping ${what}: ${reason}.`);
  }
  return true;
}

/**
 * Inside a test or hook: whether the selected Git lacks `feature`. Logs the reason when it does,
 * and throws instead in CI or with `TYPE_GIT_REQUIRE_NATIVE_FEATURES=true`.
 */
export function lacksGitFeatureInTest(feature: GitFeature, what: string): boolean {
  const reason = featureReason(feature);
  if (reason === undefined) {
    return false;
  }
  if (REQUIRED) {
    throw new Error(requiredMessage(what, reason));
  }
  console.warn(`Skipping ${what}: ${reason}.`);
  return true;
}
