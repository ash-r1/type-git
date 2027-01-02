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
  it('keeps the settings a pull of divergent branches asks for', () => {
    const stderr = [
      'From /srv/origin',
      '   7d1a759..eac641f  main       -> origin/main',
      'hint: You have divergent branches and need to specify how to reconcile them.',
      'hint: You can do so by running one of the following commands sometime before',
      'hint: your next pull:',
      'hint: ',
      'hint:   git config pull.rebase false  # merge',
      'hint:   git config pull.rebase true   # rebase',
      'hint:   git config pull.ff only       # fast-forward only',
      'hint: ',
      'hint: You can replace "git config" with "git config --global" to set a default',
      'fatal: Need to specify how to reconcile divergent branches.',
      '',
    ].join('\n');
    expect(failure(['pull'], stderr)).toEqual({
      message: [
        'Need to specify how to reconcile divergent branches.',
        'git config pull.rebase false  # merge',
        'git config pull.rebase true   # rebase',
        'git config pull.ff only       # fast-forward only',
      ].join('\n'),
      category: 'unknown',
    });
  });
  it('reads the settings of a pull only from its own hint, not from a trace echo or a hook', () => {
    // A traced command line whose argument holds such a line (Git echoes it over lines).
    const traced = [
      "12:00:00.000000 git.c:460 trace: built-in: git pull origin 'a",
      'hint:   git config pull.rebase tok-secret',
      "b'",
      'hint:   git config pull.rebase false  # merge',
      'fatal: Need to specify how to reconcile divergent branches.',
      '',
    ].join('\n');
    expect(failure(['pull', 'origin', 'a\nb'], traced).message).toBe(
      'Need to specify how to reconcile divergent branches.\ngit config pull.rebase false  # merge',
    );
    // A hook's lines keep their limit, and are not added again as settings.
    const hook = Array.from({ length: 21 }, () => 'hint:   git config pull.rebase false').join(
      '\n',
    );
    const refused = failure(['commit', '-m', 'x'], `${hook}\n`).message;
    expect(refused.split('\n').filter((line) => line.startsWith('git config pull.'))).toEqual([]);
    expect(refused.split('\n').length).toBeLessThanOrEqual(21);
  });
  it('names the conflicted paths of a commit a revert could not revert', () => {
    const stderr =
      'error: could not revert 70f2fc3... b\nhint: After resolving the conflicts, mark them with\n';
    expect(
      failure(
        ['revert', '--no-edit', 'HEAD~1'],
        stderr,
        'Auto-merging f\nCONFLICT (content): Merge conflict in f\n',
      ),
    ).toEqual({
      message: 'could not revert 70f2fc3... b\nCONFLICT (content): Merge conflict in f',
      category: 'conflict',
    });
  });

  it("names the conflicted paths behind Git 2.25's am-based rebase", () => {
    const stdout = [
      'First, rewinding head to replay your work on top of it...',
      'Applying: m',
      'Auto-merging f',
      'CONFLICT (content): Merge conflict in f',
      'Patch failed at 0001 m',
      '',
    ].join('\n');
    const stderr =
      "error: Failed to merge in the changes.\nhint: Use 'git am --show-current-patch' to see the failed patch\n";
    expect(failure(['rebase', 'side'], stderr, stdout).message).toBe(
      'Failed to merge in the changes.\nCONFLICT (content): Merge conflict in f',
    );
  });

  it("names a submodule's conflict, not the hint ort prints beside it", () => {
    const stdout =
      'Failed to merge submodule sub\nCONFLICT (submodule): Merge conflict in sub\n' +
      'Automatic merge failed; fix conflicts and then commit the result.\n';
    const stderr =
      'hint: Recursive merging with submodules currently only supports trivial cases.\n' +
      'hint: Please manually handle the merging of each conflicted submodule.\n';
    expect(failure(['merge', 'side'], stderr, stdout)).toEqual({
      message: 'CONFLICT (submodule): Merge conflict in sub',
      category: 'conflict',
    });
  });
});
