// Rows of the Git-derived type corpora whose argv Git accepts, but only because Git reads an
// operand-spelled word that starts with "-" as an option. The strict API spells options as
// option tuples, so the runtime refuses these operand objects ("Use an explicit ["--"] separator
// before an operand starting with a dash"), and the types refuse the plainest of them as well
// (src/commands/dash-operand-types.ts). A generated type corpus expects a refusal for these
// rows, listed in test/fixtures/type-literal-operand-refusals.json;
// src/commands/type-literal-operand-refusals.test.ts checks that the runtime refuses each.
import { readFileSync } from 'node:fs';

const { rows } = JSON.parse(
  readFileSync(new URL('../test/fixtures/type-literal-operand-refusals.json', import.meta.url), 'utf8'),
);
const keys = new Set(rows.map(([command, tokens]) => `${command} ${JSON.stringify(tokens)}`));

/** The type expectation of a corpus row: Git's verdict, unless the strict API spells it otherwise. */
export function typeAccepted(command, tokens, valid) {
  return valid && !keys.has(`${command} ${JSON.stringify(tokens)}`);
}
