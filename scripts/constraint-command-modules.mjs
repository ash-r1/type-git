import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from '@typescript/typescript6';

/**
 * Transpile the per-command constraint modules (`src/constraints/commands/*.ts`) into
 * `<scratch>/commands/`, next to a transpiled `commands.js` aggregator.
 */
export async function writeCommandConstraintModules(root, scratch) {
  const source = join(typeof root === 'string' ? root : fileURLToPath(root), 'src/constraints/commands');
  await mkdir(join(scratch, 'commands'), { recursive: true });
  for (const entry of await readdir(source)) {
    if (!entry.endsWith('.ts')) continue;
    const text = await readFile(join(source, entry), 'utf8');
    const { outputText } = ts.transpileModule(text, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    });
    await writeFile(join(scratch, 'commands', entry.replace(/\.ts$/, '.js')), outputText);
  }
}
