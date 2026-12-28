/**
 * Vitest setup: real-Git tests read no global configuration of the person running them.
 *
 * A developer's `~/.gitconfig` can hold settings that change Git's output, or that an older Git
 * refuses outright (Git 2.30 dies on `gpg.format=ssh`). Each worker gets an empty home directory
 * instead. `GIT_CONFIG_GLOBAL` would need Git 2.32, so `HOME` and `XDG_CONFIG_HOME` are moved.
 * The system configuration is kept: Git for Windows keeps its install settings there.
 * `core.autocrlf=false` matches what CI sets globally before the tests run.
 * Configuration passed through the environment (`GIT_CONFIG_GLOBAL`, `GIT_CONFIG_PARAMETERS`,
 * `GIT_CONFIG_COUNT` with its keys and values) is removed as well. The directory is removed
 * after the file's tests. Tests that check how configuration is read set their own `HOME`.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { afterAll } from 'vitest';

const home = mkdtempSync(join(tmpdir(), 'type-git-test-home-'));
mkdirSync(join(home, '.config'));
writeFileSync(join(home, '.gitconfig'), '[core]\n\tautocrlf = false\n');
process.env.HOME = home;
process.env.XDG_CONFIG_HOME = join(home, '.config');
for (const name of Object.keys(process.env)) {
  if (
    name === 'GIT_CONFIG_GLOBAL' ||
    name === 'GIT_CONFIG_PARAMETERS' ||
    name === 'GIT_CONFIG_COUNT' ||
    /^GIT_CONFIG_(KEY|VALUE)_\d+$/.test(name)
  ) {
    delete process.env[name];
  }
}

afterAll(() => {
  rmSync(home, { recursive: true, force: true });
});
