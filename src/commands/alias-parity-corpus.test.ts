import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { isLiteralOperandRefusal } from '../../test/support/literal-operand.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

type Corpus = {
  cases: { alias: string; command: string; tokens: unknown[]; argv: string[]; status: number }[];
};

/** Native alias outcomes recorded by scripts/alias-parity-corpus.mjs (each equal to its command's). */
const corpus: Corpus = readJsonFixture<Corpus>('alias-parity-corpus.json');

/** The strict builder's argv after the command words, or its refusal message. */
function build(command: string, tokens: unknown[]): string[] | string {
  try {
    return commandArguments(command as never, tokens as never, true).slice(
      command.split(' ').length,
    );
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return 'refused';
  }
}

const ALIASES = [
  ['stage', 'add'],
  ['init-db', 'init'],
] as const;
const spec = (name: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(`../../spec/${name}`, import.meta.url), 'utf8'));

describe('built-in alias parity corpus', () => {
  it('keeps each alias scope and rule set equal to the command it names', () => {
    const scopes = spec('git-command-scopes.json');
    const rules = spec('git-command-rules.json');
    for (const [alias, command] of ALIASES) {
      expect(scopes[alias]).toEqual(scopes[command]);
      expect(JSON.stringify(rules[alias]).replaceAll(`"cli.${alias}.`, `"cli.${command}.`)).toBe(
        JSON.stringify(rules[command]),
      );
    }
  });

  // Rules marked as a type-git restriction refuse on purpose what Git accepts (for init, an
  // invalid initial branch in an existing repository, which Git ignores with a warning).
  it('accepts every alias argv that Git ran successfully, except type-git restrictions', () => {
    const refused: string[] = [];
    for (const row of corpus.cases.filter((candidate) => candidate.status === 0)) {
      const result = build(row.alias, row.tokens);
      if (result === 'refused') {
        try {
          commandArguments(row.alias as never, row.tokens as never, true);
        } catch (error) {
          if (
            error instanceof GitArgumentError &&
            !isLiteralOperandRefusal(row.tokens, error) &&
            !error.message.includes('type-git restriction')
          ) {
            refused.push(`${JSON.stringify(row.argv)}: ${error.message}`);
          }
        }
      }
    }
    expect(refused).toEqual([]);
  });

  it('records the native outcomes of both aliases', () => {
    expect(new Set(corpus.cases.map((row) => row.alias))).toEqual(new Set(['stage', 'init-db']));
  });

  it('builds every typed argv of an alias exactly like the command it names', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      const aliased = build(row.alias, row.tokens);
      const named = build(row.command, row.tokens);
      if (JSON.stringify(aliased) !== JSON.stringify(named)) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: ${row.alias} ${JSON.stringify(aliased)}; ${row.command} ${JSON.stringify(named)}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });
});
