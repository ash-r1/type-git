/**
 * tagList() and branchList() read one name per entry whatever the column.* configuration says,
 * and clean() returns the paths Git C-quotes in its messages decoded.
 */

import { writeFileSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import { compareVersions } from '../internal/version.js';

const env = {
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
};

describe('column configuration and quoted paths', () => {
  let base: string;
  let git: GitContext;

  beforeAll(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-column-')));
    git = { runtime: createNodeAdapters(), env };
  }, 60_000);

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('lists tags and branches one per entry with column.ui=always', async () => {
    const repo = await initRepo(git, join(base, 'column'), { initialBranch: 'main' });
    await tg.raw(repo, ['commit', '-q', '--allow-empty', '-m', 'x']);
    for (const name of ['a', 'b', 'c']) {
      await tg.raw(repo, ['tag', name]);
      await tg.raw(repo, ['branch', `topic-${name}`]);
    }
    await tg.raw(repo, ['config', 'column.ui', 'always']);
    await tg.raw(repo, ['config', 'column.tag', 'always']);
    await tg.raw(repo, ['config', 'column.branch', 'always']);
    expect(await tg.tagList(repo)).toEqual(['a', 'b', 'c']);
    expect(await tg.tagList(repo, { lines: 1 })).toHaveLength(3);
    const branches = await tg.branchList(repo);
    expect(branches.map((branch) => branch.name)).toEqual([
      'main',
      'topic-a',
      'topic-b',
      'topic-c',
    ]);
  });

  it('decodes the paths that clean reports C-quoted', async () => {
    const repo = await initRepo(git, join(base, 'clean'), { initialBranch: 'main' });
    const work = join(base, 'clean');
    // Windows refuses a tab or a double quote in a file name.
    const special = process.platform === 'win32' ? [] : ['d\tx', 'q"z'];
    if (special.length > 0) {
      await mkdir(join(work, 'd\tx'));
      await writeFile(join(work, 'd\tx', 'f'), 'x');
      await writeFile(join(work, 'q"z'), 'x');
    }
    await writeFile(join(work, 'ü'), 'x');
    await writeFile(join(work, 'plain'), 'x');
    const expected = special.length > 0 ? ['d\tx/', 'plain', 'q"z', 'ü'] : ['plain', 'ü'];
    expect(await tg.clean(repo, { dryRun: true, directories: true })).toEqual(expected);
    await tg.raw(repo, ['config', 'core.quotePath', 'false']);
    expect(await tg.clean(repo, { dryRun: true, directories: true })).toEqual(expected);
    expect(await tg.clean(repo, { force: true, directories: true })).toEqual(expected);
  });

  it.skipIf(process.platform !== 'linux')(
    'keeps the quoted form of a cleaned name that is not valid UTF-8',
    async () => {
      const repo = await initRepo(git, join(base, 'latin1'), { initialBranch: 'main' });
      for (const byte of [0xe8, 0xe9]) {
        const name = Buffer.concat([
          Buffer.from(`${join(base, 'latin1')}/caf`),
          Buffer.from([byte]),
        ]);
        writeFileSync(name, 'x');
      }
      // Valid names that hold U+FFFD or begin with U+FEFF are decoded.
      writeFileSync(join(base, 'latin1', 'a\uFFFDb'), 'x');
      writeFileSync(join(base, 'latin1', '\uFEFFreadme'), 'x');
      const expected = ['"caf\\350"', '"caf\\351"', 'a\uFFFDb', '\uFEFFreadme'];
      expect((await tg.clean(repo, { dryRun: true })).sort()).toEqual(expected.sort());
      // The same when core.quotePath is off, which prints the bytes unquoted.
      await tg.raw(repo, ['config', 'core.quotePath', 'false']);
      expect((await tg.clean(repo, { dryRun: true })).sort()).toEqual(expected.sort());
    },
  );

  it.skipIf(process.platform === 'win32')(
    'reads the commit subject when log.showSignature is set',
    async () => {
      const work = join(base, 'signed');
      const repo = await initRepo(git, work, { initialBranch: 'main' });
      // SSH signatures need Git 2.34. A stub signer gives the commit a gpgsig header, so Git
      // prints the result of checking it ("No signature" here) above the subject.
      if (compareVersions(await tg.version(git), '2.34.0') < 0) {
        return;
      }
      const signer = join(base, 'stub-signer.sh');
      await writeFile(
        signer,
        '#!/bin/sh\nfor last; do :; done\n' +
          'printf -- \'-----BEGIN SSH SIGNATURE-----\\nAAAA\\n-----END SSH SIGNATURE-----\\n\' > "$last.sig"\n',
      );
      await chmod(signer, 0o755);
      for (const [name, value] of [
        ['gpg.format', 'ssh'],
        ['gpg.ssh.program', signer],
        ['user.signingkey', 'key::ssh-ed25519 AAAA'],
        ['commit.gpgSign', 'true'],
        ['log.showSignature', 'true'],
      ] as const) {
        await tg.raw(repo, ['config', name, value]);
      }
      await writeFile(join(work, 'f'), 'x');
      await tg.add(repo, ['f']);
      const result = await tg.commitEx(repo, { message: 'signed subject' });
      expect(result.summary).toBe('signed subject');
      const listed = await tg.raw(repo, ['log', '-1', '--format=%s']);
      expect(listed.stdout).not.toBe('signed subject\n');
    },
  );
});
