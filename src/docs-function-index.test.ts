/**
 * The website's function index lists every runtime export of the main, LFS, plumbing, legacy,
 * strict and Node.js entries, in English and in Japanese, so a new function cannot be left out
 * of the user-facing list.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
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
const PAGES = {
  en: join(docs, 'guides', '05-git-operations.mdx'),
  ja: join(docs, 'ja', 'guides', '05-git-operations.mdx'),
} as const;
const ENTRIES = {
  'type-git': main,
  'type-git/lfs': lfs,
  'type-git/plumbing': plumbing,
  'type-git/legacy': legacy,
  'type-git/strict': strict,
  'type-git/node': node,
} as const;

describe('website function index', () => {
  for (const [locale, page] of Object.entries(PAGES)) {
    it(`names every runtime export (${locale})`, () => {
      const text = readFileSync(page, 'utf8');
      const missing = Object.entries(ENTRIES).flatMap(([entry, module]) =>
        Object.keys(module)
          .filter((name) => !(text.includes(`\`${name}\``) || text.includes(`\`${name}(`)))
          .map((name) => `${entry}: ${name}`),
      );
      expect(missing).toEqual([]);
    });
  }
});
