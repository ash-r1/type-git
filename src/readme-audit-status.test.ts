/**
 * The README's "Audit status" section must match the coverage ledger.
 *
 * `docs/design/command-coverage.md` is generated from the audit records. The README repeats its
 * totals and names the audited commands, so a PR that completes an audit must update both.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root: string = join(dirname(fileURLToPath(import.meta.url)), '..');
const readme: string = readFileSync(join(root, 'README.md'), 'utf8');
const ledger: string = readFileSync(join(root, 'docs/design/command-coverage.md'), 'utf8');

const totals: RegExpExecArray | null =
  /Total typed operation scopes: (\d+)\. Completed constraint audits: (\d+)/.exec(ledger);
const completeScopes: string[] = [...ledger.matchAll(/^\| `([^`]+)` \|[^|]*\| complete \|/gm)].map(
  (m) => m[1] as string,
);

const NEXT_BULLET = /\n(?:- |\n)/;
const CODE_SPAN = /`([^`]+)`/g;
const WHITESPACE = /\s+/g;
const EARLIER_BASELINE_ROW = /^\| `([^`]+)` \|.*closure-baseline/gm;

/** Text of the README bullet that starts with `**<label>`, up to the next bullet or blank line. */
function bullet(label: string): string {
  const start = readme.indexOf(`- **${label}`);
  if (start < 0) {
    throw new Error(`README bullet "${label}" not found`);
  }
  const rest = readme.slice(start + 2);
  const end = rest.search(NEXT_BULLET);
  return (end < 0 ? rest : rest.slice(0, end)).replace(WHITESPACE, ' ');
}

/** Backticked names in a README bullet. */
function names(text: string): Set<string> {
  return new Set([...text.matchAll(CODE_SPAN)].map((m) => m[1] as string));
}

describe('README audit status', () => {
  it('reads the totals and complete rows from the ledger', () => {
    expect(totals).not.toBeNull();
    expect(completeScopes.length).toBe(Number(totals?.[2]));
  });

  it('states the ledger counts', () => {
    const total = Number(totals?.[1]);
    const audited = Number(totals?.[2]);
    expect(bullet('Audited')).toContain(`Audited (${audited} of ${total} scopes)`);
    expect(bullet('Typed but not yet audited')).toContain(`the other ${total - audited} scopes`);
  });

  it('names every audited command and no audited command as unaudited', () => {
    const audited = names(bullet('Audited'));
    const unaudited = names(bullet('Typed but not yet audited'));
    for (const scope of completeScopes) {
      expect(audited, `README does not list audited scope ${scope}`).toContain(scope);
      expect(unaudited, `README lists audited scope ${scope} as unaudited`).not.toContain(scope);
    }
    for (const name of audited) {
      expect(completeScopes, `README lists ${name} as audited`).toContain(name);
    }
  });

  it('lists exactly the scopes whose closure names an earlier Git release as being re-audited', () => {
    const earlier = [...ledger.matchAll(EARLIER_BASELINE_ROW)].map((m) => m[1] as string);
    // With no scope left on an earlier release, the bullet is dropped altogether.
    if (earlier.length === 0) {
      expect(readme).not.toContain('- **Being re-audited');
      return;
    }
    const reaudited = names(bullet('Being re-audited'));
    expect([...reaudited].sort()).toEqual([...earlier].sort());
    for (const name of reaudited) {
      expect(ledger, `README lists unknown scope ${name}`).toContain(`| \`${name}\` |`);
      expect(
        completeScopes,
        `README lists audited scope ${name} as being re-audited`,
      ).not.toContain(name);
    }
  });
});
