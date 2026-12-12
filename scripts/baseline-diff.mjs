// Impact report for moving the pinned Git baseline to a newer release.
//
//   node scripts/baseline-diff.mjs <old-git-source> <new-git-source> \
//     [--snapshots <old-spec-upstream-dir> <new-spec-upstream-dir>] [--json <file>]
//
// For every function that a completion closure in spec/command-audit.json lists, the report
// compares the refusal sites, the same-file references and the comment-free definition
// (signature and body, compared as C tokens so that only layout is ignored) between the two
// source trees, and names the scopes whose closures they belong to. A
// scope whose functions are all unchanged is a carry-over candidate; it still needs the
// cross-cutting review (parse-options.c, revision.c, diff.c) that no per-scope closure covers.
//
// With --snapshots, the report also compares the option tables, numeric options, revision
// options and command inventory that the importers wrote for each release (run them in two
// scratch copies of the repository; see docs/design/audit-completion.md).
//
// The old source must be the pinned baseline; run the report before moving it.
// The report is evidence for a reviewer. It never edits the ledger or promotes a scope.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { completionGaps } from './audit-completion.mjs';
import { functionBody, referencedFunctions, refusalSites, views } from './refusal-sites.mjs';
import { requireGitSource } from './upstream-baseline.mjs';

// String and character literals (escapes include a line continuation), identifiers, numbers, multi-character operators, then any
// other single non-space character. Comments are already blanked by views().
const C_TOKEN =
  /"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|[A-Za-z_]\w*|\.?\d(?:[eEpP][+-]|[\w.])*|\.\.\.|->|\+\+|--|<<=|>>=|<<|>>|<=|>=|==|!=|&&|\|\||##|[-+*\/%&|^]=|\S/g;

/** Refusal sites, references and body digest of one function, or `{ missing }` when absent. */
export function describeFunction(source, name) {
  let body;
  try {
    const { code, scan } = views(source);
    const { start, end } = functionBody(scan, name);
    // Include the signature: it starts after the previous declaration or definition.
    const head = code.slice(0, start);
    const from = Math.max(head.lastIndexOf(';'), head.lastIndexOf('}')) + 1;
    // Compare C tokens: literals stay verbatim, operators keep their boundaries (a++ + b is
    // not a + ++b), and preprocessor directives such as #ifdef stay part of the definition.
    body = (code.slice(from, end).match(C_TOKEN) ?? []).join(' ');
  } catch (error) {
    return { missing: String(error.message) };
  }
  return {
    sites: refusalSites(source, name).map(({ call, text }) => `${call}: ${text ?? ''}`),
    references: referencedFunctions(source, name),
    body: createHash('sha256').update(body).digest('hex'),
  };
}

/** What changed for one function between two descriptions; `undefined` when nothing did. */
export function functionChange(before, after) {
  if (before.missing || after.missing) {
    // Unresolvable in both trees (absent or defined twice) is reported, never carried over.
    return { missing: before.missing && after.missing ? 'both' : after.missing ? 'new' : 'old' };
  }
  const added = (a, b) => b.filter((x) => !a.includes(x));
  const change = {
    sitesAdded: added(before.sites, after.sites),
    sitesRemoved: added(after.sites, before.sites),
    referencesAdded: added(before.references, after.references),
    referencesRemoved: added(after.references, before.references),
    bodyChanged: before.body !== after.body,
  };
  const changed =
    change.bodyChanged ||
    ['sitesAdded', 'sitesRemoved', 'referencesAdded', 'referencesRemoved'].some((k) => change[k].length);
  return changed ? change : undefined;
}

/** Per-function changes and per-scope impact for every closure in the ledger. */
export function closureImpact(audit, baseline, readOld, readNew) {
  const functions = {};
  const scopes = [];
  for (const [scope, record] of Object.entries(audit.commands)) {
    const closure = record.closure;
    // Git LFS closures move with the git-lfs baseline, not with Git's.
    if (!closure || closure.lfs) continue;
    const hits = [];
    for (const [file, names] of Object.entries(closure.sources)) {
      for (const name of names) {
        const key = `${file}:${name}`;
        if (!(key in functions)) {
          functions[key] = functionChange(
            describeFunction(readOld(file), name),
            describeFunction(readNew(file), name),
          );
        }
        if (functions[key]) hits.push(key);
      }
    }
    const complete = completionGaps(record, { facets: audit.facets, baseline }).length === 0;
    scopes.push({ scope, complete, changedFunctions: hits, files: Object.keys(closure.sources) });
  }
  for (const key of Object.keys(functions)) if (!functions[key]) delete functions[key];
  return { functions, scopes };
}

/** Option-table, numeric, revision and inventory differences between two snapshot dirs. */
export function snapshotDiff(load) {
  const tables = (dir) => {
    const map = new Map();
    for (const file of load(dir, 'git-option-tables').files) {
      // Several functions of one file can each declare a table with the same name, and one
      // function can declare it more than once; the occurrence number keeps them apart.
      const seen = new Map();
      for (const table of file.tables ?? []) {
        const base = `${file.file}#${table.function ?? ''}#${table.name}`;
        const n = seen.get(base) ?? 0;
        seen.set(base, n + 1);
        map.set(n ? `${base}#${n + 1}` : base, table.options);
      }
    }
    return map;
  };
  const optionKey = (o) => `${o.long ?? ''}|${o.short ?? ''}|${o.kind}`;
  // Every extracted field can change behavior (callbacks, targets, flags, defaults).
  const optionShape = (o) => JSON.stringify(o, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v,
  );
  const [oldTables, newTables] = [tables('old'), tables('new')];
  const optionTables = [];
  for (const name of new Set([...oldTables.keys(), ...newTables.keys()])) {
    const a = new Map((oldTables.get(name) ?? []).map((o) => [optionKey(o), o]));
    const b = new Map((newTables.get(name) ?? []).map((o) => [optionKey(o), o]));
    const entry = {
      table: name,
      ...(!oldTables.has(name) ? { table_added: true } : {}),
      ...(!newTables.has(name) ? { table_removed: true } : {}),
      added: [...b.keys()].filter((k) => !a.has(k)),
      removed: [...a.keys()].filter((k) => !b.has(k)),
      changed: [...a.keys()].filter((k) => b.has(k) && optionShape(a.get(k)) !== optionShape(b.get(k))),
    };
    if (entry.added.length || entry.removed.length || entry.changed.length) optionTables.push(entry);
  }
  const keyed = (list, key) => new Map(list.map((x) => [key(x), JSON.stringify({ ...x, line: undefined })]));
  const mapDiff = (a, b) => ({
    added: [...b.keys()].filter((k) => !a.has(k)),
    removed: [...a.keys()].filter((k) => !b.has(k)),
    changed: [...a.keys()].filter((k) => b.has(k) && a.get(k) !== b.get(k)),
  });
  const numericKey = (o) => `${o.file}#${o.function ?? ''}#${o.table}#${o.flag}`;
  const revision = (dir) =>
    // Compare every parsed property (forms, detachedValue, ...); sources only locate the parser.
    new Map(
      Object.entries(load(dir, 'git-revision-options').options).map(([k, { sources, ...v }]) => [
        k,
        JSON.stringify(v, Object.keys(v).sort()),
      ]),
    );
  const commands = (dir) =>
    new Map(load(dir, 'command-inventory').commands.map((c) => [c.command, c.classification]));
  return {
    optionTables,
    numericOptions: mapDiff(
      keyed(load('old', 'git-numeric-options').options, numericKey),
      keyed(load('new', 'git-numeric-options').options, numericKey),
    ),
    revisionOptions: mapDiff(revision('old'), revision('new')),
    commands: mapDiff(commands('old'), commands('new')),
  };
}

/** Markdown summary of a report, for an issue or a pull request. */
export function renderReport(report) {
  const lines = [`# Git ${report.from} -> ${report.to} baseline impact`, ''];
  const complete = report.scopes.filter((s) => s.complete);
  const touched = complete.filter((s) => s.changedFunctions.length);
  lines.push(
    `- Closure functions changed: ${Object.keys(report.functions).length}`,
    `- Complete scopes with changed functions: ${touched.length} of ${complete.length}`,
    '',
    '## Changed closure functions',
    '',
  );
  for (const [key, change] of Object.entries(report.functions)) {
    const parts = [];
    if (change.missing) {
      parts.push({ new: 'removed', old: 'added', both: 'unresolved in both trees' }[change.missing]);
    }
    if (change.bodyChanged) parts.push('body');
    for (const k of ['sitesAdded', 'sitesRemoved', 'referencesAdded', 'referencesRemoved']) {
      if (change[k]?.length) parts.push(`${k}: ${change[k].join('; ')}`);
    }
    lines.push(`- \`${key}\`: ${parts.join(' | ')}`);
  }
  lines.push('', '## Complete scopes', '');
  for (const s of complete) {
    lines.push(`- ${s.scope}: ${s.changedFunctions.length ? s.changedFunctions.join(', ') : 'unchanged (carry-over candidate)'}`);
  }
  if (report.snapshots) {
    lines.push('', '## Option tables', '');
    for (const t of report.snapshots.optionTables) {
      lines.push(`- \`${t.table}\`: +[${t.added.join(', ')}] -[${t.removed.join(', ')}] ~[${t.changed.join(', ')}]`);
    }
    for (const [name, d] of Object.entries({
      'Numeric options': report.snapshots.numericOptions,
      'Revision options': report.snapshots.revisionOptions,
      Commands: report.snapshots.commands,
    })) {
      lines.push('', `## ${name}`, '', `- added: ${d.added.join(', ') || '-'}`, `- removed: ${d.removed.join(', ') || '-'}`, `- changed: ${d.changed.join(', ') || '-'}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

async function main(argv) {
  const usage = 'Usage: node scripts/baseline-diff.mjs <old-git-source> <new-git-source> [--snapshots <old-dir> <new-dir>] [--json <file>]';
  const [oldInput, newInput, ...rest] = argv;
  if (!oldInput || !newInput) throw new Error(usage);
  let snapshotDirs;
  let jsonOut;
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--snapshots' && rest[i + 2]) snapshotDirs = { old: resolve(rest[++i]), new: resolve(rest[++i]) };
    else if (rest[i] === '--json' && rest[i + 1]) jsonOut = resolve(rest[++i]);
    else throw new Error(usage);
  }
  const root = new URL('../', import.meta.url);
  const audit = JSON.parse(await readFile(new URL('spec/command-audit.json', root), 'utf8'));
  const inventory = JSON.parse(await readFile(new URL('spec/upstream/command-inventory.json', root), 'utf8'));
  const version = async (dir) =>
    (await readFile(join(dir, 'GIT-VERSION-GEN'), 'utf8')).match(/^DEF_VER=v(.*)$/m)?.[1] ?? 'unknown';
  const [oldGit, newGit] = [resolve(oldInput), resolve(newInput)];
  await requireGitSource(oldGit);
  const sources = new Map();
  const reader = (base) => (file) => {
    const path = join(base, file);
    if (!sources.has(path)) sources.set(path, readFile(path, 'utf8').catch(() => ''));
    return sources.get(path);
  };
  // Read every closure source up front so the impact computation stays synchronous.
  const files = new Set(
    Object.values(audit.commands)
      .filter((r) => !r.closure?.lfs)
      .flatMap((r) => Object.keys(r.closure?.sources ?? {})),
  );
  const texts = { old: new Map(), new: new Map() };
  for (const file of files) {
    texts.old.set(file, await reader(oldGit)(file));
    texts.new.set(file, await reader(newGit)(file));
  }
  const impact = closureImpact(
    audit,
    inventory.baselines.git,
    (file) => texts.old.get(file),
    (file) => texts.new.get(file),
  );
  const report = { from: await version(oldGit), to: await version(newGit), ...impact };
  if (snapshotDirs) {
    const cache = {};
    for (const side of ['old', 'new']) {
      for (const name of ['git-option-tables', 'git-numeric-options', 'git-revision-options', 'command-inventory']) {
        cache[`${side}/${name}`] = JSON.parse(await readFile(join(snapshotDirs[side], `${name}.json`), 'utf8'));
      }
    }
    report.snapshots = snapshotDiff((side, name) => cache[`${side}/${name}`]);
  }
  if (jsonOut) await writeFile(jsonOut, `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(renderReport(report));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}
