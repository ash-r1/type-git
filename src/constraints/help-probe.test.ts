import { describe, expect, it } from 'vitest';
import { reachedHelp } from './help-probe.js';

describe('reachedHelp', () => {
  it('accepts usage after -h with the exit status of Git 2.55 and Git 2.56', () => {
    expect(reachedHelp({ exitCode: 129, stdout: 'usage: git clone\n', stderr: '' })).toBe(true);
    expect(reachedHelp({ exitCode: 0, stdout: 'usage: git clone\n', stderr: '' })).toBe(true);
    expect(reachedHelp({ exitCode: 129, stdout: '', stderr: 'usage: git clone\n' })).toBe(true);
  });

  it('rejects refusals, other exit statuses and missing usage', () => {
    expect(
      reachedHelp({
        exitCode: 129,
        stdout: '',
        stderr: "error: unknown option `x'\nusage: git clone\n",
      }),
    ).toBe(false);
    expect(reachedHelp({ exitCode: 0, stdout: 'usage: git clone\n', stderr: 'fatal: x\n' })).toBe(
      false,
    );
    expect(reachedHelp({ exitCode: 128, stdout: 'usage: git clone\n', stderr: '' })).toBe(false);
    expect(reachedHelp({ exitCode: 1, stdout: 'usage: git clone\n', stderr: '' })).toBe(false);
    expect(reachedHelp({ exitCode: 0, stdout: '', stderr: '' })).toBe(false);
  });
});
