import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('.', import.meta.url));

/**
 * Static imports and re-exports (`import x from`, `export ... from`, a bare `import`) and
 * dynamic `import()` (not the type-only `typeof import()`) of a `.json` specifier, in either quote
 * style. `require('type-git/
 * package.json')` in the package-exports test reads no fixture and stays allowed.
 */
const JSON_MODULE =
  /^\s*(?:import|export)\b[^;'"]*['"][^'"]*\.json(?:\?[^'"]*)?['"]|(?<!\btypeof\s+)\bimport\(\s*['"][^'"]*\.json(?:\?[^'"]*)?['"]/m;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(path);
    }
    return entry.name.endsWith('.ts') ? [path] : [];
  });
}

describe('JSON fixtures', () => {
  it('are read with readJsonFixture, not imported as modules', () => {
    // Vitest transforms and caches every imported JSON module in its server process; the
    // fixtures together exceed the default Node.js 20 heap there.
    // This file names each form in string samples below, so it skips itself.
    const self = fileURLToPath(import.meta.url);
    const imports = sourceFiles(SRC).filter(
      (file) => file !== self && JSON_MODULE.test(readFileSync(file, 'utf8')),
    );
    expect(imports).toEqual([]);
  });

  it('flags each JSON module form', () => {
    for (const source of [
      "import corpus from '../../test/fixtures/a.json';",
      'import corpus from "../../test/fixtures/a.json";',
      "import {\n  cases,\n} from '../../test/fixtures/a.json';",
      "import corpus from '../../test/fixtures/a.json' with { type: 'json' };",
      "import '../../test/fixtures/a.json';",
      "export { default } from '../../test/fixtures/a.json';",
      "const corpus = await import('../../test/fixtures/a.json');",
      "  import corpus from '../../test/fixtures/a.json?raw';",
    ]) {
      expect(JSON_MODULE.test(source), source).toBe(true);
    }
    for (const source of [
      "import { readJsonFixture } from '../../test/support/json-fixture.js';",
      "readJsonFixture<typeof import('../../test/fixtures/a.json')>('a.json');",
      "const pkg = require('type-git/package.json');",
    ]) {
      expect(JSON_MODULE.test(source), source).toBe(false);
    }
  });
});
