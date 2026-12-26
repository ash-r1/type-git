// Independent native oracle for --end-of-options in the priority parse-options commands (status,
// add, commit, switch, restore, branch, checkout, clone, fetch, pull, push, merge, rebase, reset
// and stash push). Their ordinary option pass consumes the marker and retains every later word,
// so the command's own operand phase decides what a later "--" is: checkout takes the first one
// as its boundary, reset one at index 0 or 1, stash push only a first word, and the other
// commands read it as an ordinary operand word (a path, branch, revision or repository).
//
// Each row runs one argv in a fresh copy of a seeded repository and records how Git read the "--"
// after the marker: `boundary` when it separated operands, `word` when Git used it as an operand
// (a file named "--" was touched, or the diagnostic names "--"). The typed API spells a boundary
// as ["--"] and a literal word as { operand: '--' }, so a row fixes which of the two spellings
// type-git may accept for that argv. Rows whose "--" is never reached record no reading. Dash
// words and option words after the marker are operands to Git; type-git refuses an option tuple
// there (a restriction) and accepts the operand spelling. The rows witness the marker, not the
// closure. A marker that follows a LASTARG_DEFAULT option of branch is that option's value, so
// type-git refuses it there.
//
//   node scripts/end-of-options-operand-phase-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, openSync, rmSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';
import { gitBaseline } from './upstream-baseline.mjs';

const baseline = await gitBaseline();

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const fixture = new URL('test/fixtures/end-of-options-operand-phase-corpus.json', root);
const base = await mkdtemp(join(tmpdir(), 'type-git-eoo-operand-phase-'));
const seed = join(base, 'seed');
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_TERMINAL_PROMPT: '0',
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
  GIT_EDITOR: 'true',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_AUTHOR_DATE: '2001-01-01T00:00:00Z',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
  GIT_COMMITTER_DATE: '2001-01-01T00:00:00Z',
};
/** Execute native Git with empty file-backed stdin and report abnormal termination. */
function git(args, cwd = directory) {
  const input = openSync(join(base, 'oracle-stdin'), 'r');
  try {
    const result = spawnSync('git', args, { cwd, env, stdio: [input, 'pipe', 'pipe'], encoding: 'utf8', timeout: 60000 });
    if (result.error || result.signal) throw result.error ?? new Error(`Git terminated: ${result.signal}`);
    return result;
  } finally {
    closeSync(input);
  }
}
/** Run Git and require success: the seeding and observation steps. */
function must(args, cwd = directory) {
  const result = git(args, cwd);
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}
const operand = (value) => ({ operand: value });
const E = ['--end-of-options'];
const B = ['--'];
const lines = (text) => text.split('\n').filter((line) => line !== '');

// The seeded repository: "--", "a" and "b" are committed on main and changed in the worktree;
// branch "other" has one more commit. `staged` also stages the changes.
await writeFile(join(base, 'oracle-stdin'), '');
const version = git(['version'], base).stdout.trim();
if (version !== `git version ${baseline}`) throw new Error(`expected git version ${baseline}, got ${version}`);
must(['init', '-q', '-b', 'main', seed], base);
for (const name of ['--', 'a', 'b']) await writeFile(join(seed, name), `${name}\n`);
must(['add', '.'], seed);
must(['commit', '-q', '-m', 'one'], seed);
must(['branch', 'other'], seed);
must(['switch', '-q', 'other'], seed);
await writeFile(join(seed, 'c'), 'c\n');
must(['add', 'c'], seed);
must(['commit', '-q', '-m', 'two'], seed);
must(['switch', '-q', 'main'], seed);
for (const name of ['--', 'a', 'b']) await writeFile(join(seed, name), `${name}\nchanged\n`);

/** Whether the file "--" was touched: each path command reports it differently. */
const dashDashTouched = {
  status: (result) => lines(result.stdout).includes(' M --'),
  add: () => lines(must(['diff', '--cached', '--name-only'])).includes('--'),
  commit: () => lines(must(['show', '--name-only', '--format=', 'HEAD'])).includes('--'),
  restore: () => !lines(must(['diff', '--name-only'])).includes('--'),
  checkout: () => !lines(must(['diff', '--name-only'])).includes('--'),
  reset: () => !lines(must(['diff', '--cached', '--name-only'])).includes('--'),
  'stash push': () => !lines(must(['diff', '--name-only'])).includes('--'),
};
/** Fixed words that make each command's argv runnable, before and after the marker. */
const COMMANDS = {
  status: { options: [['--porcelain']], target: ['a'] },
  add: { options: [], target: ['a'] },
  commit: { options: [['-q'], ['-m', 'x']], target: ['a'], staged: true },
  restore: { options: [], target: ['a'] },
  checkout: { options: [['-q']], target: ['a'], first: 'HEAD' },
  reset: { options: [['-q']], target: ['a'], staged: true, first: 'HEAD' },
  'stash push': { options: [['-q']], target: ['a'] },
  switch: { options: [['-q']], target: ['other'], dashTarget: [] },
  // --contains and --merged are LASTARG_DEFAULT: they take the next word, the marker included.
  branch: { options: [], target: ['new'], extra: [[['--contains'], E, operand('main')], [['--merged'], E, operand('main')]] },
  merge: { options: [['-q']], target: ['other'] },
  rebase: { options: [['-q']], target: ['main'] },
  fetch: { options: [['-q']], target: ['.'] },
  pull: { options: [['-q']], target: ['.', 'main'] },
  push: { options: [['-q']], target: ['.', 'main:pushed'] },
  clone: { options: [['-q']], target: ['../seed', 'cloned'], dashTarget: ['cloned'] },
};

/** Token shapes after the command's fixed words; `X` is the "--" spelling under test. */
function shapes(command, spec) {
  const target = spec.target.map(operand);
  const dashTarget = (spec.dashTarget ?? spec.target).map(operand);
  const first = operand(spec.first ?? 'b');
  const rows = [
    { tokens: (X) => [E, X, ...dashTarget] },
    { tokens: (X) => [first, E, X, ...dashTarget] },
    { tokens: (X) => [first, operand('b'), E, X, ...dashTarget] },
    { tokens: (X) => [E, ...dashTarget, X, operand('b')] },
  ];
  const plain = [
    [E, ...target],
    [E, operand('-q'), ...target.slice(1)],
    [E, ['-q'], ...target.slice(1)],
    [E, ['-h']],
    [E, operand('-h')],
    [['-h'], E, operand('-x')],
    [E, E, ...target],
  ];
  return { rows, plain: [...plain, ...(spec.extra ?? [])] };
}

/** Run one argv in a fresh copy of the seed and report the outcome and the reading of "--". */
function run(command, spec, tokens, observe) {
  rmSync(directory, { recursive: true, force: true });
  cpSync(seed, directory, { recursive: true });
  if (spec.staged) must(['add', '.']);
  const argv = [...command.split(' '), ...serialize(tokens)];
  const result = git(argv);
  const stderr = lines(result.stderr.replaceAll(base, '<tmp>'));
  const diagnostic = stderr.find((line) => /^(fatal|error|usage):/.test(line)) ?? stderr[0] ?? '';
  let reading;
  if (!observe) {
    // Plain rows have no "--" after the marker.
  } else if (Object.hasOwn(dashDashTouched, command)) {
    if (result.status === 0) reading = dashDashTouched[command](result) ? 'word' : 'boundary';
  } else if (/(^|[\s'"`:/])--($|[\s'"`:])/.test(result.stderr) || /invalid refspec '\.'/.test(result.stderr)) {
    // A ref, revision or repository word "--" (push: "." then became a refspec).
    reading = 'word';
  } else if (result.status === 0) {
    reading = 'boundary';
  }
  return { argv, valid: result.status === 0, status: result.status, diagnostic, ...(reading ? { reading } : {}) };
}
/** Spell tokens without importing production serialization: a short value is the next word. */
const serialize = (tokens) => tokens.flatMap((token) => (Array.isArray(token) ? token : [token.operand]));

const cases = [];
for (const [command, spec] of Object.entries(COMMANDS)) {
  const { rows, plain } = shapes(command, spec);
  for (const row of rows) {
    const boundaryTokens = [...spec.options, ...row.tokens(B)];
    const wordTokens = [...spec.options, ...row.tokens(operand('--'))];
    // Both spellings serialize to the same argv; Git's reading decides which one is the API's.
    cases.push({ command, kind: 'dash-dash', boundaryTokens, wordTokens, ...run(command, spec, boundaryTokens, true) });
  }
  for (const shape of plain) {
    const tokens = [...spec.options, ...shape];
    cases.push({ command, kind: 'plain', tokens, ...run(command, spec, tokens, false) });
  }
}
await rm(base, { recursive: true, force: true });

const text = `${JSON.stringify({ git: baseline, cases }, null, 2)}\n`;
if (check) {
  if ((await readFile(fixture, 'utf8')) !== text) {
    console.error('test/fixtures/end-of-options-operand-phase-corpus.json differs from the native outcomes');
    process.exit(1);
  }
  console.log(`Checked ${cases.length} --end-of-options operand-phase outcomes.`);
} else {
  await mkdir(new URL('test/fixtures/', root), { recursive: true });
  await writeFile(fixture, text);
  console.log(`Wrote ${cases.length} --end-of-options operand-phase outcomes.`);
}
