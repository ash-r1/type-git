// Per-command progress report over the audit ledger and its derived evidence.
//
// command-coverage.mjs checks ledger consistency for every scope; this script
// answers "how far along is <command> and what is left" for a chosen set of
// commands, one section per facet. Everything is derived from checked-in data:
//
//   target versions   pinned upstream baseline plus the Git versions named by the
//                     native corpora that contain cases for the command
//   argument rules    generated typed CLI schema (rules, transitions, parser exit
//                     model) and any finite constraint-exploration model
//   native comparison case counts per independent native corpus fixture
//   compiler tests    test/types files recorded in the audit ledger
//   legacy profiles   runtime test files that branch on the legacy Git job
//   achieved          ledger sentences describing modeled behavior
//   delegation        ledger sentences describing work deferred to runtime or Git
//   remaining         ledger sentences describing open obligations
//   completion        the gaps that keep the scope from the completion criterion
//                     (scripts/audit-completion.mjs, docs/design/audit-completion.md)
//
// A scope with a closure reports its obligations by their recorded disposition; free
// text in "remaining" is still split by keyword. The ledger record stays authoritative. Run without arguments for the
// priority groups, or pass command names (a name also selects its "name *"
// operation scopes). --json prints the same data as JSON.
import { readdir, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { completionGaps } from './audit-completion.mjs';

const root = new URL('../', import.meta.url);
const json = async (path) => JSON.parse(await readFile(new URL(path, root), 'utf8'));

export const GROUPS = {
  core: ['status', 'diff', 'log', 'show', 'add', 'commit', 'switch', 'restore', 'branch'],
  next: ['clone', 'fetch', 'pull', 'push', 'merge', 'rebase', 'reset', 'stash'],
};

// "remains delegated to native Git" names delegated work despite the open-work verb.
const DELEGATED = /\bremain(?:s|ed)? delegated\b/i;
const DELEGATION = /delegat|defer|\bat runtime\b|runtime (?:check|validation)|native Git (?:determines|decides|reports)|opaque|dynamic/i;
// "remaining operands" names an operand slot, so only the verb marks open work.
const REMAINING = /\bremain(?:s|ed)?\b|require|pending|not (?:yet )?(?:modeled|audited|establish)|separate (?:audit|work)|obligation|further audit|unsupported|completeness/i;
const ACHIEVED = /\b(?:are|is|were|was) (?:now )?(?:modeled|checked|covered|encoded|exercised|recorded|tested|preserved|retained|rejected|accepted)\b|\bcover(?:s|ed)?\b|\bagrees?\b|\bpreserves?\b|\bmatch(?:es)?\b/i;
/**
 * Classify one ledger clause. Explicit open work wins over delegation wording ("dynamic
 * literals remain separate obligations" is still open), then delegation, then explicit
 * achievements; a clause that matches none stays remaining so unclassified text never
 * reads as done.
 */
export const classify = (s) =>
  DELEGATED.test(s) ? 'delegation' : REMAINING.test(s) ? 'remaining' : DELEGATION.test(s) ? 'delegation' : ACHIEVED.test(s) ? 'achieved' : 'remaining';
const VERSION = /Git ?(\d+\.\d+(?:\.\d+)?)/g;
const LEGACY = /TYPE_GIT_USE_LEGACY_VERSION|Git 2\.25/;

/** Deduplicate and sort Git versions; "Git 2.55" next to "Git 2.55.0" names the same release. */
const releases = (named) => [...new Set(named)].filter((v, _, all) => !all.some((w) => w !== v && w.startsWith(`${v}.`))).sort();
/**
 * Split ledger text into classifiable clauses. Sentence and semicolon boundaries always
 * separate clauses, since the ledger joins achieved and open items with them regardless of
 * the next word's case.
 */
export const sentences = (text) => (text ?? '').split(/(?<=\.)\s+|;\s+/).map((s) => s.trim()).filter(Boolean);

/** Count native corpus cases per command scope, with the Git releases each fixture names. */
async function loadCorpora() {
  const dir = new URL('test/fixtures/', root);
  const entries = await readdir(dir, { withFileTypes: true });
  // A corpus too large for one file is split into `<name>-corpus/part-*.json`.
  const fixtures = [];
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    if (entry.isFile() && entry.name.endsWith('.json')) {
      fixtures.push({ fixture: `test/fixtures/${entry.name}`, files: [`test/fixtures/${entry.name}`] });
    } else if (entry.isDirectory() && entry.name.endsWith('-corpus')) {
      const parts = (await readdir(new URL(`${entry.name}/`, dir)))
        .filter((n) => /^part-.*\.json$/.test(n))
        .sort()
        .map((n) => `test/fixtures/${entry.name}/${n}`);
      if (parts.length) fixtures.push({ fixture: `test/fixtures/${entry.name}/`, files: parts });
    }
  }
  const corpora = [];
  for (const { fixture, files } of fixtures) {
    const profiles = [];
    const counts = new Map();
    for (const file of files) {
      const data = await json(file);
      if (!Array.isArray(data?.cases)) continue;
      profiles.push(String(data.profile ?? data.scope ?? data.source ?? ''));
      for (const row of data.cases) {
        if (typeof row?.command !== 'string') continue;
        // A root-dispatch row ("stash" with argv "stash push ...") also counts toward the
        // operation scope it reaches; only audited scopes are ever looked up.
        const keys = [row.command];
        if (Array.isArray(row.argv) && row.argv[0] === row.command && typeof row.argv[1] === 'string') {
          keys.push(`${row.command} ${row.argv[1]}`);
        }
        for (const key of keys) {
          const entry = counts.get(key) ?? { cases: 0, accepted: 0 };
          entry.cases += 1;
          if (row.valid === true || row.accepted === true) entry.accepted += 1;
          counts.set(key, entry);
        }
      }
    }
    const versions = releases(profiles.flatMap((profile) => [...profile.matchAll(VERSION)].map((m) => m[1])));
    if (counts.size) corpora.push({ fixture, versions, counts });
  }
  return corpora;
}

/**
 * Build the progress report for the requested commands; each name also selects its
 * "name *" operation scopes. Throws when a name has no audit record.
 */
export async function commandProgress(requested) {
  const [audit, inventory, cli, exploration, corpora] = await Promise.all([
    json('spec/command-audit.json'),
    json('spec/upstream/command-inventory.json'),
    json('docs/design/command-exploration.json'),
    json('docs/design/constraint-exploration.json'),
    loadCorpora(),
  ]);
  const legacyTests = new Set();
  for (const test of new Set(Object.values(audit.commands).flatMap((r) => r.tests))) {
    if (!test.startsWith('test/types/') && test.endsWith('.ts') && LEGACY.test(await readFile(new URL(test, root), 'utf8'))) legacyTests.add(test);
  }
  const schemas = new Map(cli.commands.map((entry) => [entry.command, entry]));
  const scopesOf = (name) => Object.keys(audit.commands).filter((c) => c === name || c.startsWith(`${name} `)).sort();
  return requested.map((name) => {
    const scopes = scopesOf(name);
    if (!scopes.length) throw new Error(`${name}: no audit record`);
    return {
      command: name,
      scopes: scopes.map((scope) => {
        const record = audit.commands[scope];
        const schema = schemas.get(scope);
        const native = corpora
          .filter((c) => c.counts.has(scope))
          .map((c) => ({ fixture: c.fixture, versions: c.versions, ...c.counts.get(scope) }));
        const text = sentences(record.remaining);
        const obligations = record.closure?.obligations ?? [];
        const by = (disposition) =>
          obligations.filter((o) => o.disposition === disposition).map((o) => `${o.id}: ${o.summary}`);
        return {
          scope,
          state: record.state,
          evidence: audit.facets.filter((facet) => record.evidence?.[facet]?.length),
          versions: {
            // `lfs` and its `lfs …` scopes are audited against the pinned git-lfs release.
            tool: isLfsScope(scope) ? 'Git LFS' : 'Git',
            pinned: isLfsScope(scope) ? inventory.baselines.lfs : inventory.baselines.git,
            native: releases(native.flatMap((n) => n.versions)),
            source: schema?.parserExit?.source ?? null,
            legacyTests: record.tests.filter((t) => legacyTests.has(t)),
          },
          argumentRules: {
            typedCommandAPI: Boolean(record.typedCommandAPI),
            rules: schema?.rules ?? 0,
            transitions: schema?.transitions?.length ?? 0,
            parserExitModel: Boolean(schema?.parserExit),
            unknownOptions: schema?.parserExit?.unknownOptions ?? null,
            finiteModels: exploration
              .filter((m) => m.command === scope || record.models.includes(m.command))
              .map((m) => ({ type: m.type, scope: m.scope ?? 'options', total: m.total, accepted: m.accepted })),
          },
          nativeComparison: { cases: native.reduce((n, c) => n + c.cases, 0), corpora: native },
          compilerTests: record.tests.filter((t) => t.startsWith('test/types/')),
          runtimeTests: record.tests.filter((t) => !t.startsWith('test/types/')),
          completion: {
            closure: Boolean(record.closure),
            gaps: completionGaps(record, { facets: audit.facets, baseline: inventory.baselines.git, lfsBaseline: inventory.baselines.lfs }),
          },
          achieved: [...by('modeled'), ...text.filter((s) => classify(s) === 'achieved')],
          delegation: [...by('delegated'), ...text.filter((s) => classify(s) === 'delegation')],
          excluded: by('excluded'),
          remaining: [...by('open'), ...text.filter((s) => classify(s) === 'remaining')],
        };
      }),
    };
  });
}

/** Whether a scope is git-lfs's own: the root `lfs` record or an `lfs …` subcommand. */
const isLfsScope = (scope) => scope === 'lfs' || scope.startsWith('lfs ');

/** Render a progress report as a summary table followed by one section per scope. */
function markdown(report, facets) {
  const lines = ['# Command progress', '',
    'Derived from spec/command-audit.json, the generated command schemas and the native corpora in test/fixtures. Completion gaps follow docs/design/audit-completion.md. Closure obligations are listed by their recorded disposition; other delegation and remaining items are keyword-classified ledger sentences, and the ledger text is authoritative.', '',
    '| Scope | Audit | Completion gaps | Evidence facets | Pinned / native version | Legacy test files | Rules | Transitions | Parser-exit model | Finite models | Native cases | Runtime / compiler test files |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'];
  for (const { scopes } of report) {
    for (const s of scopes) {
      lines.push(`| \`${s.scope}\` | ${s.state} | ${s.completion.gaps.length} | ${s.evidence.length}/${facets.length} | ${s.versions.tool} ${s.versions.pinned} / ${s.versions.native.join(', ') || '—'} | ${s.versions.legacyTests.length} | ${s.argumentRules.rules} | ${s.argumentRules.transitions} | ${s.argumentRules.parserExitModel ? 'yes' : 'no'} | ${s.argumentRules.finiteModels.length} | ${s.nativeComparison.cases} | ${s.runtimeTests.length} / ${s.compilerTests.length} |`);
    }
  }
  for (const { scopes } of report) {
    for (const s of scopes) {
      lines.push('', `## \`${s.scope}\``, '');
      lines.push(`- Target versions: pinned ${s.versions.tool} ${s.versions.pinned}; native corpora ${s.versions.native.join(', ') || 'none'}${s.versions.source ? `; parser source ${s.versions.source}` : ''}.`);
      lines.push(`- Legacy-profile runtime tests: ${s.versions.legacyTests.join(', ') || 'none'}.`);
      lines.push(`- Completion gaps: ${s.completion.gaps.join(', ') || 'none'}.`);
      lines.push(`- Missing evidence facets: ${facets.filter((f) => !s.evidence.includes(f)).join(', ') || 'none'}.`);
      lines.push(`- Native comparison: ${s.nativeComparison.corpora.map((c) => `${c.fixture} ${c.cases} (${c.accepted} accepted)`).join('; ') || 'no corpus cases'}.`);
      lines.push(`- Finite models: ${s.argumentRules.finiteModels.map((m) => `${m.type} ${m.scope} ${m.accepted}/${m.total}`).join('; ') || 'none'}.`);
      lines.push('- Achieved:', ...(s.achieved.length ? s.achieved.map((d) => `  - ${d}`) : ['  - none recorded']));
      lines.push('- Delegation:', ...(s.delegation.length ? s.delegation.map((d) => `  - ${d}`) : ['  - none recorded']));
      if (s.excluded.length) lines.push('- Excluded:', ...s.excluded.map((d) => `  - ${d}`));
      lines.push('- Remaining:', ...(s.remaining.length ? s.remaining.map((d) => `  - ${d}`) : ['  - none recorded']));
    }
  }
  return `${lines.join('\n')}\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const names = args.filter((a) => a !== '--json').flatMap((a) => GROUPS[a] ?? [a]);
  const report = await commandProgress(names.length ? names : [...GROUPS.core, ...GROUPS.next]);
  const { facets } = await json('spec/command-audit.json');
  process.stdout.write(asJson ? `${JSON.stringify(report, null, 2)}\n` : markdown(report, facets));
}
