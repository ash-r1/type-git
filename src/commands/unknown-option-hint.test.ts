import { describe, expect, it } from 'vitest';
import { commandArguments } from './build.js';

/**
 * Words Git accepts on the command line that the tuple form spells differently: the refusal says
 * how to write them.
 */
describe('unknown option hints', () => {
  const refusal = (command: Parameters<typeof commandArguments>[0], args: readonly unknown[]) => {
    try {
      commandArguments(command, args, true);
    } catch (error) {
      return (error as Error).message;
    }
    throw new Error('accepted');
  };

  it('splits a value attached to a short or long option', () => {
    expect(refusal('log', [['-n5']])).toBe('log: unknown option -n5 (write it as ["-n", "5"])');
    expect(refusal('status', [['-uno']])).toBe(
      'status: unknown option -uno (write it as ["-u", "no"])',
    );
    expect(refusal('log', [['--format=%h']])).toBe(
      'log: unknown option --format=%h (give the value in its own element: ["--format", "%h"])',
    );
  });

  it('splits short options written in one word, up to the one that takes a value', () => {
    expect(refusal('status', [['-sb']])).toBe(
      'status: unknown option -sb (write it as ["-s"], ["-b"])',
    );
    expect(refusal('commit', [['-am'], { operand: 'msg' }])).toBe(
      'commit: unknown option -am (write it as ["-a"], ["-m", "<value>"])',
    );
    // A trailing letter whose value is optional takes none.
    expect(refusal('status', [['-su']])).toBe(
      'status: unknown option -su (write it as ["-s"], ["-u"])',
    );
  });

  it('spells the value of a boolean option as a boolean', () => {
    // git-lfs reads its options with pflag, where a boolean option takes =true or =false.
    expect(refusal('lfs install', [['--force=false']])).toBe(
      'lfs install: unknown option --force=false (give the value in its own element: ["--force", false])',
    );
    expect(refusal('lfs install', [['--force=yes']])).toBe(
      'lfs install: unknown option --force=yes',
    );
    // A boolean short option in a word is on; the letters after it are options too.
    expect(refusal('lfs install', [['-fl']])).toBe(
      'lfs install: unknown option -fl (write it as ["-f"], ["-l"])',
    );
  });

  it('names an operand "-" and a scope registered under its own name', () => {
    expect(refusal('switch', [['-']])).toBe(
      'switch: unknown option - (pass "-" as an operand: { operand: "-" })',
    );
    expect(refusal('diff', [['--no-index'], { operand: 'a' }, { operand: 'b' }])).toBe(
      'diff: unknown option --no-index (run it as the command "diff --no-index")',
    );
  });

  it('adds nothing when no spelling of the word is an option', () => {
    expect(refusal('log', [['--definitely-not']])).toBe('log: unknown option --definitely-not');
    expect(refusal('status', [['-sQ']])).toBe('status: unknown option -sQ');
    expect(refusal('log', [['--nope=1']])).toBe('log: unknown option --nope=1');
    expect(refusal('log', [['']])).toBe('log: unknown option "" (an empty word)');
    // A flag takes no value, so no value is suggested for it.
    expect(refusal('log', [['--oneline=1']])).toBe('log: unknown option --oneline=1');
  });

  it('says how to give a missing value', () => {
    expect(refusal('switch', [['-c'], { operand: 'b' }])).toBe(
      '-c: missing option value; give it in the same tuple, as in ["-c", "<value>"]',
    );
  });
});
