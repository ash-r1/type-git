import { readdir, readFile, writeFile } from 'node:fs/promises';
import { checkClosureShape, closureSourceProblems, completionGaps, refusalSnapshotName } from './audit-completion.mjs';
const root = new URL('../', import.meta.url);
const inventory = JSON.parse(await readFile(new URL('spec/upstream/command-inventory.json', root), 'utf8'));
const audit = JSON.parse(await readFile(new URL('spec/command-audit.json', root), 'utf8'));
const exploration = JSON.parse(await readFile(new URL('docs/design/constraint-exploration.json', root), 'utf8'));
const cli = JSON.parse(await readFile(new URL('docs/design/command-exploration.json', root), 'utf8'));
const refusalSnapshot = JSON.parse(await readFile(new URL('spec/upstream/git-refusal-sites.json', root), 'utf8'));
const lfsRefusalSnapshot = JSON.parse(await readFile(new URL('spec/upstream/lfs-refusal-sites.json', root), 'utf8'));
// Every Git source file the upstream snapshots pin, so a closure can only cite pinned files.
const pinnedGit = new Map();
for (const [path, digest] of Object.entries(inventory.sources)) if (path.startsWith('git/')) pinnedGit.set(path.slice(4), digest);
for (const name of ['git-option-tables', 'git-revision-options']) {
  const snapshot = JSON.parse(await readFile(new URL(`spec/upstream/${name}.json`, root), 'utf8'));
  for (const record of snapshot.files ?? []) pinnedGit.set(record.file, record.sha256);
  for (const [path, digest] of Object.entries(snapshot.headers ?? {})) pinnedGit.set(path, digest);
}
if (refusalSnapshot.baseline !== inventory.baselines.git) throw new Error('Refusal-site snapshot is for another Git baseline');
// Closures that still name an earlier release are compared with a snapshot of that release. The
// inventory pins the baseline only, so the earlier snapshot's own fingerprints stand in for the
// pins and the fingerprint comparison is vacuous there: the upstream-snapshots CI job, which
// reproduces that snapshot from the release's source (verify-upstream.mjs --earlier-git), is
// what guards its contents.
const gitSnapshots = new Map([[inventory.baselines.git, { snapshot: refusalSnapshot, pinned: pinnedGit }]]);
// The functions each release's closures list; a snapshot records exactly these.
const closureFunctions = new Map();
for (const [command, record] of Object.entries(audit.commands)) {
  if (!record.closure || record.closure.lfs) continue;
  const release = record.closure.git;
  try {
    refusalSnapshotName(release, inventory.baselines.git);
  } catch (error) {
    throw new Error(`${command}: closure.git: ${error.message}`);
  }
  const functions = closureFunctions.get(release) ?? new Set();
  for (const [file, names] of Object.entries(record.closure.sources ?? {})) for (const name of names) functions.add(`${file}:${name}`);
  closureFunctions.set(release, functions);
}
const closureReleases = new Set(closureFunctions.keys());
for (const release of closureReleases) {
  if (gitSnapshots.has(release)) continue;
  const name = refusalSnapshotName(release, inventory.baselines.git);
  let snapshot;
  try {
    snapshot = JSON.parse(await readFile(new URL(`spec/upstream/${name}.json`, root), 'utf8'));
  } catch {
    throw new Error(`A closure names Git ${release}; record spec/upstream/${name}.json with import-refusal-sites.mjs on that source`);
  }
  if (snapshot.baseline !== release) throw new Error(`${name}.json is for Git ${snapshot.baseline}`);
  gitSnapshots.set(release, { snapshot, pinned: new Map(Object.entries(snapshot.files).map(([file, record]) => [file, record.sha256])) });
}
// An earlier snapshot is not pinned by the inventory, so check here, without the source, that it
// records the functions its closures list and no others (a closure that left the release, or a
// function a closure dropped, leaves the snapshot stale until it is imported again).
for (const [release, functions] of closureFunctions) {
  if (release === inventory.baselines.git) continue;
  const { snapshot } = gitSnapshots.get(release);
  const recorded = new Set(Object.entries(snapshot.files).flatMap(([file, record]) => Object.keys(record.functions ?? {}).map((name) => `${file}:${name}`)));
  const missing = [...functions].filter((key) => !recorded.has(key));
  const extra = [...recorded].filter((key) => !functions.has(key));
  if (missing.length || extra.length) {
    throw new Error(`${refusalSnapshotName(release, inventory.baselines.git)}.json is stale (missing: ${missing.join(', ') || 'none'}; not listed: ${extra.join(', ') || 'none'}); import it again from the Git ${release} source`);
  }
}
for (const file of await readdir(new URL('spec/upstream/', root))) {
  const release = /^git-refusal-sites-(.*)\.json$/.exec(file)?.[1];
  if (release === undefined) continue;
  if (!/^\d+\.\d+\.\d+$/.test(release)) throw new Error(`spec/upstream/${file}: not named after a Git release`);
  if (release === inventory.baselines.git) throw new Error(`spec/upstream/${file}: the baseline's sites belong in git-refusal-sites.json; delete it`);
  if (!closureReleases.has(release)) throw new Error(`spec/upstream/${file}: no closure names Git ${release}; delete it`);
}
if (lfsRefusalSnapshot.baseline !== inventory.baselines.lfs) throw new Error('LFS refusal-site snapshot is for another Git LFS baseline');
// Every git-lfs source file the command inventory pins.
const pinnedLfs = new Map();
for (const [path, digest] of Object.entries(inventory.sources)) if (path.startsWith('lfs/')) pinnedLfs.set(path.slice(4), digest);
const cliNames = new Set(cli.commands.map((entry) => entry.command));
const models = new Set(exploration.filter((r) => r.scope !== 'operands').map((r) => r.command));
const commands = new Map(inventory.commands.map((entry) => [entry.command, entry]));
if (commands.size !== inventory.commands.length) throw new Error('Duplicate upstream inventory entries');
const sourcedLibraries = new Set(['sh-i18n', 'sh-setup']);
for (const { command } of inventory.commands) {
  const record = audit.commands[command];
  if (!record) throw new Error(`${command}: upstream inventory entry has no audit record`);
  if (record.apiApplicability === 'sourced-library') {
    if (!sourcedLibraries.has(command) || record.typedCommandAPI) throw new Error(`${command}: invalid sourced-library exclusion`);
  } else if (!record.typedCommandAPI) throw new Error(`${command}: upstream executable lacks a typed CLI scope`);
}
for (const command of cliNames) {
  if (!audit.commands[command]?.typedCommandAPI) throw new Error(`${command}: generated CLI scope lacks an audit record`);
}

for (const command of Object.keys(audit.commands)) {
  if (!commands.has(command)) commands.set(command, { command, classification: 'reviewed-scope', sources: [] });
}
const rows = [...commands.values()].sort((a, b) => a.command < b.command ? -1 : a.command > b.command ? 1 : 0);
for (const [command, record] of Object.entries(audit.commands)) {
  if (record.typedCommandAPI && !cliNames.has(command)) throw new Error(`${command}: missing typed command schema`);
  for (const model of record.models) if (!models.has(model)) throw new Error(`${command}: unknown model ${model}`);
  if (record.closure) {
    checkClosureShape(command, record.closure, audit.completion.exclusions);
    const problems = record.closure.lfs
      ? closureSourceProblems(record.closure, lfsRefusalSnapshot, pinnedLfs)
      : closureSourceProblems(record.closure, gitSnapshots.get(record.closure.git).snapshot, gitSnapshots.get(record.closure.git).pinned);
    if (problems.length) throw new Error(`${command}: closure disagrees with the pinned source: ${problems.join('; ')}`);
  }
  // The state is derived from the completion criterion, never asserted by hand: a scope
  // with no gaps must say complete, and a complete scope must have no gaps.
  const gaps = completionGaps(record, { facets: audit.facets, baseline: inventory.baselines.git, lfsBaseline: inventory.baselines.lfs });
  if (record.state === 'complete' && gaps.length) throw new Error(`${command}: complete with gaps ${gaps.join(', ')}`);
  if (record.state !== 'complete' && !gaps.length) throw new Error(`${command}: meets the completion criterion; record it as complete`);
  for (const test of record.tests) await readFile(new URL(test, root));
  // Closure evidence is a plain repository path, so a renamed fixture breaks the build.
  for (const file of new Set((record.closure?.obligations ?? []).flatMap((o) => o.evidence ?? []))) {
    await readFile(new URL(file, root));
  }
}
const summary = {
  baselines: inventory.baselines,
  inventoryEntries: inventory.commands.length,
  inventoryTypedCLI: inventory.commands.filter(({ command }) => audit.commands[command]?.typedCommandAPI).length,
  sourcedLibraries: inventory.commands.filter(({ command }) => audit.commands[command]?.apiApplicability === 'sourced-library').map(({ command }) => command),
  typedScopes: cliNames.size,
  auditedScopes: rows.length,
  completeConstraintAudits: rows.filter(({ command }) => audit.commands[command]?.state === 'complete').length,
  finalRules: cli.commands.reduce((sum, entry) => sum + entry.rules, 0),
  callbackTransitions: cli.commands.reduce((sum, entry) => sum + (entry.transitions?.length ?? 0), 0),
  interpretation: 'Typed API coverage is separate from upstream constraint completeness. Exploration is exact only over the declared finite normalized-state domains, not over all argv or repository states.',
};
const summaryText = JSON.stringify(summary, null, 2) + '\n';
const summaryTarget = new URL('docs/design/command-coverage.json', root);
if (process.argv.includes('--check')) {
  if (await readFile(summaryTarget, 'utf8').catch(() => '') !== summaryText) throw new Error('Command coverage summary is stale; run pnpm constraints:generate');
} else await writeFile(summaryTarget, summaryText);
const lines = ['# Upstream command coverage', '',
  `Baseline: Git ${inventory.baselines.git}; Git LFS ${inventory.baselines.lfs}; Cobra ${inventory.baselines.cobra}.`, '',
  inventory.scope, '',
  '**Inventory is not implementation coverage.** Entries without an audit record are pending. A finite model count is not proof that upstream constraints were fully discovered.', '',
  `Inventory contains ${inventory.commands.length} entries; the table also includes individually reviewed operation scopes. Candidate nested dispatch names are retained in the JSON inventory, not counted as audited operations.`, '',
  'In command-coverage.json, `auditedScopes` counts the rows of this ledger (every typed operation scope plus the sourced shell libraries), whatever their state; the completed audits are `completeConstraintAudits`.', '',
  `Typed inventory entries: ${summary.inventoryTypedCLI}/${summary.inventoryEntries}; sourced-library exclusions: ${summary.sourcedLibraries.length}. Total typed operation scopes: ${summary.typedScopes}. Completed constraint audits: ${summary.completeConstraintAudits}.`, '',
  '| Command / operation | Classification | Audit | Typed CLI | Models | Remaining work |',
  '| --- | --- | --- | --- | --- | --- |'];
/** Ledger prose for scopes without a closure; completion gaps for scopes with one. */
function remainingWork(record) {
  if (!record?.closure) return record?.remaining ?? 'Audit every applicable facet.';
  const gaps = completionGaps(record, { facets: audit.facets, baseline: inventory.baselines.git, lfsBaseline: inventory.baselines.lfs });
  return gaps.length ? `Completion gaps: ${gaps.join(', ')}.` : 'None; the audit closure is complete.';
}
for (const entry of rows) {
  const record = audit.commands[entry.command];
  lines.push(`| \`${entry.command}\` | ${entry.classification} | ${record?.state ?? 'pending'} | ${record?.apiApplicability === 'sourced-library' ? 'n/a (sourced library)' : record?.typedCommandAPI ? 'yes' : 'pending'} | ${(record?.models ?? []).join(', ')} | ${remainingWork(record)} |`);
}
const text = lines.join('\n') + '\n';
const target = new URL('docs/design/command-coverage.md', root);
if (process.argv.includes('--check')) {
  if (await readFile(target, 'utf8').catch(() => '') !== text) throw new Error('Command coverage is stale; run pnpm constraints:generate');
} else await writeFile(target, text);
console.log(`Coverage ledger checked: ${rows.length} scopes, ${rows.filter((r) => audit.commands[r.command]?.state === 'complete').length} complete.`);
