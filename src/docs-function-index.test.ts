/**
 * The website's function index lists every runtime export of the main, LFS, plumbing, legacy,
 * strict and runtime entries, in English and in Japanese, so a new function cannot be left out
 * of the user-facing list, and names nothing that is not exported. Each entry's section names
 * that entry's exports, so a name listed under the wrong import path fails too.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as bun from './adapters/bun/index.js';
import * as deno from './adapters/deno/index.js';
import * as node from './adapters/node/index.js';
import * as main from './index.js';
import * as legacy from './legacy/index.js';
import * as lfs from './lfs/index.js';
import * as plumbing from './plumbing/index.js';
import * as strict from './strict/index.js';

const docs = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'website',
  'src',
  'content',
  'docs',
);
/** Each page and the heading of its index, which runs to the end of the page. */
const PAGES = {
  en: [join(docs, 'guides', '05-git-operations.mdx'), '## Function Index'],
  ja: [join(docs, 'ja', 'guides', '05-git-operations.mdx'), '## 関数の一覧'],
} as const;
const ENTRIES = {
  'type-git': main,
  'type-git/lfs': lfs,
  'type-git/plumbing': plumbing,
  'type-git/legacy': legacy,
  'type-git/strict': strict,
  'type-git/node': node,
  'type-git/bun': bun,
  'type-git/deno': deno,
} as const;
type Entry = keyof typeof ENTRIES;
/** The entries each section of the index (by the start of its heading) lists. */
const SECTIONS: Record<keyof typeof PAGES, readonly (readonly [string, readonly Entry[]])[]> = {
  en: [
    ['### Main entry', ['type-git']],
    ['### `type-git/lfs`', ['type-git/lfs']],
    ['### `type-git/plumbing`', ['type-git/plumbing']],
    ['### Runtime entries', ['type-git/node', 'type-git/bun', 'type-git/deno']],
    ['### `type-git/legacy` and', ['type-git/legacy', 'type-git/strict']],
  ],
  ja: [
    ['### メインエントリー', ['type-git']],
    ['### `type-git/lfs`', ['type-git/lfs']],
    ['### `type-git/plumbing`', ['type-git/plumbing']],
    ['### ランタイムのエントリー', ['type-git/node', 'type-git/bun', 'type-git/deno']],
    ['### `type-git/legacy` と', ['type-git/legacy', 'type-git/strict']],
  ],
};
const EXPORTS = new Set(Object.values(ENTRIES).flatMap((module) => Object.keys(module)));
/** The list item of `entry` in a section, up to the next item or the end of the section. */
const entryItem = (entry: string): RegExp =>
  new RegExp(`^- \`${entry.replace('/', '\\/')}\`[^]*?(?=^- |(?![^]))`, 'm');
/** The start of each `###` section of the index. */
const SECTION_START = /^(?=### )/m;
const NAME = /`([A-Za-z_$][\w$]*)(?:\([^`]*\))?`/g;

describe('website function index', () => {
  for (const [locale, [page, heading]] of Object.entries(PAGES)) {
    const whole = readFileSync(page, 'utf8');
    const start = whole.indexOf(heading);
    const index = whole.slice(start);

    it(`names every runtime export (${locale})`, () => {
      expect(start).toBeGreaterThan(-1);
      const listed = new Set([...index.matchAll(NAME)].map((match) => match[1]));
      const missing = Object.entries(ENTRIES).flatMap(([entry, module]) =>
        Object.keys(module)
          .filter((name) => !listed.has(name))
          .map((name) => `${entry}: ${name}`),
      );
      expect(missing).toEqual([]);
    });

    it(`names only exports (${locale})`, () => {
      expect(start).toBeGreaterThan(-1);
      const stale = [...index.matchAll(NAME)]
        .map((match) => match[1] as string)
        .filter((name) => !EXPORTS.has(name));
      expect(stale).toEqual([]);
    });

    it(`lists each name under an entry that exports it (${locale})`, () => {
      const sections = index.split(SECTION_START).slice(1);
      const headings = sections.map((section) => section.slice(0, section.indexOf('\n')));
      const expected = SECTIONS[locale as keyof typeof PAGES];
      expect(
        headings.map((title) => expected.findIndex(([prefix]) => title.startsWith(prefix))),
      ).toEqual(expected.map((_, i) => i));
      const problems = sections.flatMap((section, i) => {
        const entries = expected[i]?.[1] ?? [];
        // A section for several entries lists each in its own `- \`<entry>\`` item.
        const parts: [readonly Entry[], string][] =
          entries.length === 1
            ? [[entries, section]]
            : entries.map((entry) => [[entry], section.match(entryItem(entry))?.[0] ?? '']);
        return parts.flatMap(([own, text]) => {
          const names = new Set([...text.matchAll(NAME)].map((match) => match[1] as string));
          const exported = new Set(own.flatMap((entry) => Object.keys(ENTRIES[entry])));
          return [
            ...[...names]
              .filter((name) => !exported.has(name))
              .map((name) => `${own}: lists ${name}`),
            ...[...exported]
              .filter((name) => !names.has(name))
              .map((name) => `${own}: lacks ${name}`),
          ];
        });
      });
      expect(problems).toEqual([]);
    });
  }
});
