// Independent native oracle for empty file-name values that Git can never use: the shared diff
// option --output (diff.c:diff_opt_output opens its file while options are parsed) in every
// command that reaches it, clone --reference and --separate-git-dir, and init
// --separate-git-dir. Outcomes come from the baseline Git itself, run from the top of a two-commit
// repository and from a subdirectory (repository commands), or from outside any repository
// (clone and init). No Type-Git schema or validator decides a case.
import { closeSync, openSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { oracleEnv } from './checkout-oracle.mjs';
import { gitBaseline } from './upstream-baseline.mjs';

const baseline = await gitBaseline();

const root = new URL('../', import.meta.url);
const directory = await mkdtemp(join(tmpdir(), 'type-git-empty-file-option-'));
const outside = join(directory, 'outside');
const work = join(outside, 'work');
const env = { ...oracleEnv(directory), GIT_CEILING_DIRECTORIES: directory };
/** Run native Git in a directory with empty file-backed stdin; signals are recorded. */
function git(cwd, args) {
  const input = openSync(join(directory, 'oracle-input'), 'r');
  try {
    const result = spawnSync('git', ['-C', cwd, ...args], { env, stdio: [input, 'pipe', 'pipe'], encoding: 'utf8', timeout: 60000 });
    if (result.error) throw result.error;
    return result;
  } finally { closeSync(input); }
}
/** Run a fixture setup step, which must succeed. */
function setup(args) {
  const result = git(work, args);
  if (result.status !== 0 || result.signal) throw new Error(`Setup failed: ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}
const operand = value => ({ operand: value });
/** Spell API tokens independently: values attach with "=", flags stand alone. */
const serialize = tokens => tokens.flatMap(token => {
  if (!Array.isArray(token)) return [token.operand];
  if (token.length === 1) return [token[0]];
  const [flag, value] = token;
  return [`${flag}=${value}`];
});

/**
 * Classify one run. A command succeeds with status 0; a row with -h is a help request that
 * succeeds when Git exits 129 with only its usage text. A diagnostic (error, fatal or usage) with
 * status 128 or 129 is a refusal; anything else stops the oracle.
 */
function classify(argv, where, result) {
  if (result.signal) throw new Error(`Git terminated: ${result.signal} ${JSON.stringify(argv)} (${where})`);
  const help = argv.includes('-h') && (result.status === 0 || result.status === 129) && /^usage: /.test(result.stdout + result.stderr) && !/^(BUG|fatal|error):/m.test(result.stderr);
  const ok = help || result.status === 0;
  const failed = (result.status === 129 && /^(error|usage):/m.test(result.stderr)) || (result.status === 128 && /^(fatal|error):/m.test(result.stderr));
  if (!ok && !failed) throw new Error(`Unclassified ${JSON.stringify(argv)} (${where}): ${result.status}: ${result.stdout.slice(0, 200)}${result.stderr.slice(0, 200)}`);
  return ok;
}

try {
  await writeFile(join(directory, 'oracle-input'), '');
  await mkdir(join(work, 'dir'), { recursive: true });
  if (git(directory, ['--version']).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  setup(['init', '-q']);
  await writeFile(join(work, 'dir', 'file'), 'one\ntwo\n');
  setup(['add', '.']);
  setup(['commit', '-qm', 'root']);
  await writeFile(join(work, 'dir', 'file'), 'one\ntwo\nthree\n');
  setup(['commit', '-qam', 'second']);
  await writeFile(join(work, 'dir', 'file'), 'one\ntwo\nthree x\n');
  setup(['stash', 'push', '-q']);

  const cases = [];
  const seen = new Set();
  /** Run one row in every place; it is valid only when Git accepts it in all of them. */
  const record = async (command, tokens, places, inRepository) => {
    const argv = [...command.split(' '), ...serialize(tokens)];
    if (seen.has(argv.join('\0'))) throw new Error(`Duplicate ${JSON.stringify(argv)}`);
    seen.add(argv.join('\0'));
    const outcomes = [];
    for (const place of places) {
      if (inRepository) {
        setup(['reset', '-q', '--hard', 'HEAD']);
        setup(['clean', '-fdqx']);
      } else {
        for (const name of ['dest', 'sep', 'init-dir']) await rm(join(outside, name), { recursive: true, force: true });
      }
      const cwd = inRepository ? (place === 'top' ? work : join(work, 'dir')) : outside;
      const result = git(cwd, argv);
      outcomes.push({ place, valid: classify(argv, place, result), status: result.status, diagnostic: (result.stderr.split('\n').find(line => /^(BUG|fatal|error|usage):/.test(line)) ?? '').trim() });
    }
    const failure = outcomes.find(outcome => !outcome.valid);
    const acceptedIn = outcomes.filter(outcome => outcome.valid).map(outcome => outcome.place);
    cases.push({ command, tokens, argv, inRepository, valid: !failure, ...(failure ? { status: failure.status, place: failure.place, diagnostic: failure.diagnostic } : {}), ...(failure && acceptedIn.length ? { acceptedIn } : {}) });
  };

  // Commands whose option parsing reaches diff.c:diff_opt_output. The sampled words go between the
  // fixed options and the operands. Path operands are only run from the top of the worktree.
  const both = ['top', 'subdirectory'];
  const forms = [
    { command: 'diff', before: [], after: [], places: both },
    { command: 'diff', before: [['--cached']], after: [], places: both },
    { command: 'diff-files', before: [], after: [], places: both },
    { command: 'diff-index', before: [], after: [operand('HEAD')], places: both },
    { command: 'diff-tree', before: [['-r']], after: [operand('HEAD~1'), operand('HEAD')], places: both },
    { command: 'log', before: [['--max-count', '1']], after: [], places: both },
    { command: 'show', before: [], after: [], places: both },
    { command: 'whatchanged', before: [['--i-still-use-this'], ['--max-count', '1']], after: [], places: both },
    { command: 'format-patch', before: [['--stdout']], after: [operand('HEAD~1..HEAD')], places: both },
    { command: 'rev-list', before: [], after: [operand('HEAD')], places: both },
    { command: 'shortlog', before: [], after: [operand('HEAD')], places: both },
    { command: 'range-diff', before: [], after: [operand('HEAD~1'), operand('HEAD~1'), operand('HEAD')], places: both },
    { command: 'reflog', before: [], after: [], places: both },
    { command: 'reflog show', before: [], after: [], places: both },
    { command: 'stash show', before: [], after: [], places: both },
    { command: 'fast-export', before: [], after: [operand('HEAD')], places: both },
    { command: 'blame', before: [], after: [operand('dir/file')], places: ['top'] },
    { command: 'annotate', before: [], after: [operand('dir/file')], places: ['top'] },
    { command: 'pickaxe', before: [], after: [operand('dir/file')], places: ['top'] },
    { command: 'diff --no-index', before: [], after: [operand('dir/file'), operand('dir/file')], places: ['top'] },
    // These run a sequencer, a tool or a walk whose successful runs need more state, or (Git 2.55.0
    // last-modified with a named --output) abort natively, so only the refused and help rows run.
    { command: 'cherry-pick', before: [], after: [operand('HEAD')], places: both, emptyOnly: true },
    { command: 'revert', before: [], after: [operand('HEAD')], places: both, emptyOnly: true },
    { command: 'replay', before: [['--onto', 'HEAD~1']], after: [operand('HEAD~1..HEAD')], places: both, emptyOnly: true },
    { command: 'last-modified', before: [], after: [], places: both, emptyOnly: true },
    { command: 'backfill', before: [], after: [], places: both, emptyOnly: true },
    { command: 'diff-pairs', before: [['-z']], after: [], places: both, emptyOnly: true },
    { command: 'difftool', before: [['--no-prompt'], ['--extcmd', 'true']], after: [], places: both, emptyOnly: true },
  ];
  const empty = ['--output', ''];
  const named = ['--output', 'out.txt'];
  const optionSets = [
    [empty], [named], [empty, ['-h']], [['-h'], empty], [named, ['-h']],
    [empty, named], [named, empty],
  ];
  const emptySets = [[empty], [empty, ['-h']], [['-h'], empty]];
  for (const form of forms) {
    for (const options of form.emptyOnly ? emptySets : optionSets) await record(form.command, [...form.before, ...options, ...form.after], form.places, true);
  }

  // clone checks every --reference and the --separate-git-dir path after option parsing; a later
  // --no-reference or --no-separate-git-dir clears them first, and -h exits while parsing.
  const source = operand('work');
  const dest = operand('dest');
  const cloneSets = [
    [['--reference', '']], [['--reference', 'work']], [['--reference', ''], ['--no-reference']],
    [['--no-reference'], ['--reference', '']], [['--reference', 'work'], ['--reference', '']],
    [['--reference', ''], ['--reference', 'work']], [['--reference', ''], ['-h']], [['-h'], ['--reference', '']],
    [['--reference-if-able', '']], [['--reference-if-able', ''], ['--reference', '']],
    [['--separate-git-dir', '']], [['--separate-git-dir', 'sep']], [['--separate-git-dir', ''], ['--no-separate-git-dir']],
    [['--separate-git-dir', 'sep'], ['--separate-git-dir', '']], [['--separate-git-dir', ''], ['--separate-git-dir', 'sep']],
    [['--separate-git-dir', ''], ['-h']], [['--separate-git-dir', ''], ['--bare']],
    [['--reference', ''], ['--separate-git-dir', 'sep']],
  ];
  for (const options of cloneSets) await record('clone', [...options, source, dest], ['outside'], false);
  const initSets = [
    [['--separate-git-dir', '']], [['--separate-git-dir', 'sep']], [['--separate-git-dir', ''], ['--no-separate-git-dir']],
    [['--separate-git-dir', ''], ['--separate-git-dir', 'sep']], [['--separate-git-dir', ''], ['-h']],
  ];
  for (const options of initSets) await record('init', [...options, operand('init-dir')], ['outside'], false);

  const profile = `Git ${baseline}, LC_ALL=C; repository commands run in a two-commit repository with one stash, from the top and from a subdirectory (valid only when every place succeeds); clone and init run outside any repository; empty stdin`;
  // One case per line keeps the fixture small enough to review.
  const fixture = `{"profile":${JSON.stringify(profile)},"cases":[\n${cases.map(row => JSON.stringify(row)).join(',\n')}\n]}\n`;
  // Literal-type witnesses: a few accepted and refused rows per rule, kept small for the contract
  // type-check heap; every row is still compared with the runtime builder.
  const witness = (command, tokens) => {
    const row = cases.find(entry => entry.command === command && JSON.stringify(entry.tokens) === JSON.stringify(tokens));
    if (!row) throw new Error(`Missing witness ${command} ${JSON.stringify(tokens)}`);
    return row;
  };
  const head = operand('HEAD');
  const witnesses = [
    witness('diff', [empty]), witness('diff', [named]), witness('diff', [named, empty]),
    witness('diff-files', [empty, ['-h']]), witness('diff-index', [empty, head]),
    witness('log', [['--max-count', '1'], empty]), witness('log', [['--max-count', '1'], empty, ['-h']]),
    witness('show', [named]), witness('show', [empty]),
    witness('clone', [['--reference', ''], source, dest]), witness('clone', [['--reference', 'work'], source, dest]),
    witness('clone', [['--reference', ''], ['--no-reference'], source, dest]),
    witness('clone', [['--separate-git-dir', ''], source, dest]), witness('clone', [['--separate-git-dir', 'sep'], source, dest]),
    witness('clone', [['--separate-git-dir', ''], ['-h'], source, dest]),
  ];
  const types = `// Generated by node scripts/empty-file-option-corpus.mjs from independent Git outcomes.
import type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';
type Check<T extends true> = T;
type Accepted<C extends 'diff' | 'diff-files' | 'diff-index' | 'log' | 'show' | 'clone', A> = A extends readonly GitCommandArgument<C>[] ? ([CheckedCommandArguments<C, A, { integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern' }>] extends [never] ? false : true) : false;
export type NativeEmptyFileOptionCases = readonly [\n` + witnesses.map(row => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n') + '\n];\n';
  for (const [path, content] of [['test/fixtures/empty-file-option-corpus.json', fixture], ['test/types/empty-file-option-corpus.ts', types]]) {
    const target = new URL(path, root);
    if (process.argv.includes('--check')) {
      if (await readFile(target, 'utf8').catch(() => '') !== content) throw new Error(`${path} is stale`);
    } else await writeFile(target, content);
  }
  console.log(`Generated/checked ${cases.length} independent empty file-option outcomes.`);
} finally { await rm(directory, { recursive: true, force: true }); }
