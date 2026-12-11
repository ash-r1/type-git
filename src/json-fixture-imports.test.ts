import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('.', import.meta.url));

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
    const imports = sourceFiles(SRC).filter((file) =>
      /^import\s[^;]*from\s+'[^']*\.json'/m.test(readFileSync(file, 'utf8')),
    );
    expect(imports).toEqual([]);
  });
});
