/**
 * The details a `GitError` message keeps from what Git prints beside its line: every conflicted
 * path, the paths behind `could not apply`, a kept stash entry and a missing identity. Output
 * recorded with Git 2.43.
 */

import { describe, expect, it } from 'vitest';
import type { RuntimeAdapters } from '../core/adapters.js';
import { CliRunner } from './cli-runner.js';

const runner = new CliRunner({} as RuntimeAdapters);

function failure(argv: string[], stderr: string, stdout = '', exitCode = 1) {
  const error = runner.mapError(
    { stdout, stderr, exitCode, aborted: false },
    { type: 'worktree', workdir: '/repo' },
    ['git', ...argv],
  );
  if (error === null) {
    throw new Error('expected an error');
  }
  return { message: error.message, category: error.category };
}

describe('GitError message details', () => {
  it('names every conflicted path of a merge', () => {
    expect(
      failure(
        ['merge', 'other'],
        '',
        'Auto-merging f.txt\nCONFLICT (content): Merge conflict in f.txt\nAuto-merging g.txt\n' +
          'CONFLICT (modify/delete): g.txt deleted in other and modified in HEAD.\n' +
          'Automatic merge failed; fix conflicts and then commit the result.\n',
      ),
    ).toEqual({
      message:
        'CONFLICT (content): Merge conflict in f.txt\n' +
        'CONFLICT (modify/delete): g.txt deleted in other and modified in HEAD.',
      category: 'conflict',
    });
  });

  it('names the conflicted paths of a commit a rebase could not apply', () => {
    expect(
      failure(
        ['rebase', 'other'],
        'Rebasing (1/1)error: could not apply d1f23eb... m\n' +
          'hint: Resolve all conflicts manually, mark them as resolved with\n' +
          'hint: "git add/rm <conflicted_files>", then run "git rebase --continue".\n' +
          'Could not apply d1f23eb... m\n',
        'Auto-merging f.txt\nCONFLICT (content): Merge conflict in f.txt\n',
      ),
    ).toEqual({
      message: 'could not apply d1f23eb... m\nCONFLICT (content): Merge conflict in f.txt',
      category: 'conflict',
    });
  });

  it('says that stash pop kept the entry', () => {
    const stdout =
      'Auto-merging f.txt\nCONFLICT (content): Merge conflict in f.txt\nOn branch main\n' +
      'Unmerged paths:\n\tboth modified:   f.txt\n\n' +
      'no changes added to commit (use "git add" and/or "git commit -a")\n' +
      'The stash entry is kept in case you need it again.\n';
    expect(failure(['stash', 'pop'], '', stdout)).toEqual({
      message:
        'CONFLICT (content): Merge conflict in f.txt\n' +
        'The stash entry is kept in case you need it again.',
      category: 'conflict',
    });
  });

  it('says that the identity is unknown', () => {
    const stderr =
      'Author identity unknown\n\n*** Please tell me who you are.\n\nRun\n\n' +
      '  git config --global user.email "you@example.com"\n' +
      '  git config --global user.name "Your Name"\n\n' +
      "to set your account's default identity.\n" +
      'Omit --global to set the identity only in this repository.\n\n' +
      "fatal: unable to auto-detect email address (got 'root@vm.(none)')\n";
    expect(failure(['commit', '-m', 'x'], stderr, '', 128).message).toBe(
      "Author identity unknown: unable to auto-detect email address (got 'root@vm.(none)')",
    );
  });

  it('leaves other messages alone', () => {
    expect(failure(['status'], 'fatal: not a git repository\n', '', 128).message).toBe(
      'not a git repository',
    );
    // A conflict line in a commit message printed on stdout is not read for a non-conflict error.
    expect(
      failure(['log'], "fatal: bad revision 'x'\n", 'CONFLICT (content): in a message\n', 128)
        .message,
    ).toBe("bad revision 'x'");
  });
});
