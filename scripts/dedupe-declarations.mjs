// tsup's dts build writes every shared declaration chunk twice: once as ESM
// (`*.d.ts`) and once as CJS (`*.d.cts`). The chunks hold only types, so a
// single CommonJS copy can serve both: ESM declarations may import a CJS
// declaration file, but CJS declarations may not import an ESM one under
// node16. Keep each `.d.cts` chunk, drop its `.d.ts` twin, and point the ESM
// entry declarations at the `.cjs` specifier. Entry declarations (the `types`
// targets in package.json `exports`) keep both formats.
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';

// Entries smaller than this keep their own ESM body; the saving would be negligible.
const REEXPORT_THRESHOLD = 64 * 1024;

const SPECIFIER = /(\bfrom\s*|\bimport\s*\(\s*)(['"])(\.{1,2}\/[^'"]+)\.js\2/g;

function typesTargets(exports, root) {
  const found = new Set();
  const visit = (value, key) => {
    if (typeof value === 'string') {
      if (key === 'types') found.add(resolve(root, value));
    } else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) visit(v, k);
    }
  };
  visit(exports, '');
  return found;
}

async function walk(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(path)));
    else files.push(path);
  }
  return files;
}

const esmToCjs = (text) => text.replace(SPECIFIER, '$1$2$3.cjs$2');

// tsup names a chunk `<name>-<hash>`. The hash covers the chunk's text, and a chunk that
// imports another chunk names it with `.js` in the ESM build and `.cjs` in the CJS build, so
// the two copies of such a chunk get different hashes. Pair them by the name without the hash.
const chunkBase = (file) => file.replace(/-[A-Za-z0-9_-]{8}(\.d\.c?ts)$/, '$1').replace(/\.d\.c?ts$/, '');

export async function dedupeDeclarations(root, outDir = 'dist') {
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const entries = typesTargets(pkg.exports, root);
  const files = await walk(resolve(root, outDir));
  const esm = files.filter((file) => file.endsWith('.d.ts'));
  const cjsByBase = new Map();
  for (const file of files.filter((f) => f.endsWith('.d.cts') && !entries.has(f))) {
    const base = chunkBase(file);
    cjsByBase.set(base, cjsByBase.has(base) ? null : file);
  }
  // ESM chunk -> its CJS twin (same name, possibly another hash).
  const twins = new Map();
  for (const file of esm) {
    if (entries.has(file)) continue;
    const exact = `${file.slice(0, -'.d.ts'.length)}.d.cts`;
    const twin = files.includes(exact) ? exact : cjsByBase.get(chunkBase(file));
    if (twin === null) {
      throw new Error(`Several CJS declaration chunks share the name of ${relative(root, file)}`);
    }
    if (twin) twins.set(file, twin);
  }
  // Map an ESM specifier (`./x.js`) to the CJS twin's specifier (`./y.cjs`) when the target is
  // a paired chunk, and otherwise to the same name with `.cjs`.
  const mapSpecifiers = (from, text) =>
    text.replace(SPECIFIER, (match, lead, quote, spec) => {
      const target = resolve(dirname(from), `${spec.split('/').join(sep)}.d.ts`);
      const twin = twins.get(target);
      if (twin === undefined) return `${lead}${quote}${spec}.cjs${quote}`;
      const twinSpec = relative(dirname(from), twin.slice(0, -'.d.cts'.length)).split(sep).join('/');
      return `${lead}${quote}${twinSpec.startsWith('.') ? twinSpec : `./${twinSpec}`}.cjs${quote}`;
    });
  const removed = new Set();
  for (const [file, twin] of twins) {
    const [esmText, cjsText] = await Promise.all([readFile(file, 'utf8'), readFile(twin, 'utf8')]);
    if (mapSpecifiers(file, esmText) !== cjsText) {
      throw new Error(`Declaration chunks differ beyond specifiers: ${relative(root, file)}`);
    }
    removed.add(file);
  }
  for (const file of esm) {
    if (removed.has(file)) continue;
    const text = await readFile(file, 'utf8');
    const next = text.replace(SPECIFIER, (match, lead, quote, spec) => {
      const target = resolve(dirname(file), `${spec.split('/').join(sep)}.d.ts`);
      return removed.has(target) ? mapSpecifiers(file, match) : match;
    });
    if (next !== text) await writeFile(file, next);
  }
  await Promise.all([...removed].map((file) => rm(file)));
  // An entry whose declarations are inlined rather than chunked (for example the large
  // `strict` entry, whose catalogue types no other entry shares) would otherwise ship its
  // whole body twice. When the ESM entry is byte-identical to its CJS twin once specifiers
  // are mapped, reduce it to a re-export of that twin.
  for (const file of entries) {
    if (!file.endsWith('.d.ts')) continue;
    const twin = `${file.slice(0, -'.d.ts'.length)}.d.cts`;
    if (!files.includes(file) || !files.includes(twin)) continue;
    const [esmText, cjsText] = await Promise.all([readFile(file, 'utf8'), readFile(twin, 'utf8')]);
    if (esmToCjs(esmText) !== cjsText || esmText.length < REEXPORT_THRESHOLD) continue;
    const name = twin.slice(dirname(twin).length + 1, -'.d.cts'.length);
    await writeFile(file, `export * from './${name}.cjs';\n`);
  }
  return [...removed].map((file) => relative(root, file));
}
