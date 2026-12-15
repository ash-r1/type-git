import { describe, expect, it } from 'vitest';
import { printsCredential } from './cli-runner.js';

describe('printsCredential', () => {
  it('finds credential fill after global options that take the next word as their value', () => {
    expect(printsCredential(['credential', 'fill'])).toBe(true);
    for (const option of [
      '-c',
      '-C',
      '--config-env',
      '--git-dir',
      '--work-tree',
      '--namespace',
      '--super-prefix',
      '--shallow-file',
      '--attr-source',
    ]) {
      expect(printsCredential([option, 'value', 'credential', 'fill'])).toBe(true);
    }
    expect(
      printsCredential(['--config-env', 'credential.useHttpPath=X', 'credential', 'fill']),
    ).toBe(true);
    expect(printsCredential(['--no-pager', 'credential', 'fill'])).toBe(true);
  });

  it('does not take an option value for the subcommand', () => {
    expect(printsCredential(['credential', 'approve'])).toBe(false);
    expect(printsCredential(['-c', 'credential', 'fill'])).toBe(false);
    expect(printsCredential(['log', '--grep', 'credential'])).toBe(false);
  });
});
