import { readFileSync } from 'node:fs';

/** One row of a native closure corpus fixture. */
export interface ClosureCorpusRow {
  command: string;
  tokens: unknown[];
  argv: string[];
  valid: boolean;
  delegated?: boolean;
  diagnostic?: string;
  restriction?: string;
}

/**
 * Read `test/fixtures/<name>-closure-corpus.json` with fs rather than a JSON import. A JSON import is
 * transformed and cached by the Vitest server process, and the corpora together approach the
 * default heap limit of Node.js 20 there.
 */
export function loadClosureCorpus(name: string): { cases: ClosureCorpusRow[] } {
  const url = new URL(`../fixtures/${name}-closure-corpus.json`, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8')) as { cases: ClosureCorpusRow[] };
}
