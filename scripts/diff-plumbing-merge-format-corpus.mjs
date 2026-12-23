// Independent native oracle for the merge-format words (-m, -c, --cc, --dd, --remerge-diff,
// --no-diff-merges, --diff-merges=<format>, --combined-all-paths) of git diff and the plumbing
// diffs (diff-files, diff-index, diff-tree), and the plumbing completion helpers. Outcomes come
// from the baseline Git itself,
// run in a two-commit repository with a clean and a modified worktree/index. No Type-Git schema or
// validator decides a case.
import { closeSync, openSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { oracleEnv } from './checkout-oracle.mjs';
import { gitBaseline } from './upstream-baseline.mjs';

const baseline = await gitBaseline();

const root = new URL('../', import.meta.url);
const directory = await mkdtemp(join(tmpdir(), 'type-git-diff-merge-format-'));
const work = join(directory, 'work');
const env = { ...oracleEnv(directory), GIT_CEILING_DIRECTORIES: directory };
/** Run native Git in the fixture repository with empty file-backed stdin; signals are recorded. */
function git(args) {
  const input = openSync(join(directory, 'oracle-input'), 'r');
  try {
    const result = spawnSync('git', ['-C', work, ...args], { env, stdio: [input, 'pipe', 'pipe'], encoding: 'utf8', timeout: 60000 });
    if (result.error) throw result.error;
    return result;
  } finally { closeSync(input); }
}
/** Run a fixture setup step, which must succeed. */
function setup(args) {
  const result = git(args);
  if (result.status !== 0 || result.signal) throw new Error(`Setup failed: ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}
const operand = value => ({ operand: value });
/** Spell API tokens independently: long values attach with "=", short flags stand alone. */
const serialize = tokens => tokens.flatMap(token => {
  if (!Array.isArray(token)) return [token.operand];
  if (token.length === 1) return [token[0]];
  const [flag, value] = token;
  return [`${flag}=${value}`];
});

/**
 * Classify one run. A diff or a completion listing succeeds with status 0 and no diagnostics. A
 * row with a residual -h is a help request: it succeeds when Git exits 129 with only its usage
 * text. Any other diagnostic (error, fatal or usage) or Git's own BUG() abort is a refusal.
 */
function classify(argv, state, result) {
  if (result.signal) {
    if (result.signal === 'SIGABRT' && /^BUG: /m.test(result.stderr)) return false;
    throw new Error(`Git terminated: ${result.signal} ${JSON.stringify(argv)} (${state})`);
  }
  const help = argv.includes('-h') && result.status === 129 && /^usage: /.test(result.stdout + result.stderr) && !/^(BUG|fatal|error):/m.test(result.stderr);
  const ok = help || (result.status === 0 && result.stderr === '');
  const failed = (result.status === 129 && /^(error|usage):/m.test(result.stderr)) || (result.status === 128 && /^(fatal|error):/m.test(result.stderr));
  if (!ok && !failed) throw new Error(`Unclassified ${JSON.stringify(argv)} (${state}): ${result.status}: ${result.stdout.slice(0, 200)}${result.stderr.slice(0, 200)}`);
  return ok;
}

/** Restore the clean state, or dirty both the worktree and the index for the "modified" state. */
async function seedState(state) {
  setup(['reset', '-q', '--hard', 'HEAD']);
  if (state === 'modified') {
    await writeFile(join(work, 'dir', 'file'), 'one\ntwo x\n');
    await writeFile(join(work, 'staged'), 'staged x\n');
    setup(['add', 'staged']);
  }
}

try {
  await writeFile(join(directory, 'oracle-input'), '');
  await mkdir(join(work, 'dir'), { recursive: true });
  if (git(['--version']).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  setup(['init', '-q']);
  await writeFile(join(work, 'dir', 'file'), 'one\ntwo\n');
  await writeFile(join(work, 'staged'), 'staged\n');
  setup(['add', '.']);
  setup(['commit', '-qm', 'root']);
  await writeFile(join(work, 'dir', 'file'), 'one\ntwo\nthree x\n');
  setup(['commit', '-qam', 'second']);

  // Each command form places the sampled words before its fixed operands. diff-index -m is its own
  // match-missing flag (diff_merges_suppress_m_parsing), so it is also sampled as a prefix.
  const forms = [
    { command: 'diff-files', prefix: [], operands: [] },
    { command: 'diff-index', prefix: [], operands: [operand('HEAD')] },
    { command: 'diff-index', prefix: [['--cached']], operands: [operand('HEAD')] },
    { command: 'diff-index', prefix: [['-m']], operands: [operand('HEAD')] },
    { command: 'diff-tree', prefix: [['-r']], operands: [operand('HEAD~1'), operand('HEAD')] },
    { command: 'diff', prefix: [], operands: [] },
    { command: 'diff', prefix: [['--cached']], operands: [] },
    { command: 'diff', prefix: [], operands: [operand('HEAD~1'), operand('HEAD')] },
  ];
  const formats = ['off', 'none', '1', 'first-parent', 'separate', 'c', 'combined', 'cc', 'dense-combined', 'r', 'remerge', 'm', 'on'];
  const words = [
    ['-m'], ['-c'], ['--cc'], ['--dd'], ['--remerge-diff'], ['--no-diff-merges'], ['--combined-all-paths'], ['-p'],
    ...formats.map(format => ['--diff-merges', format]),
  ];
  const paths = ['--combined-all-paths'];
  const few = [['-m'], ['-c'], ['--cc'], ['--no-diff-merges'], ['--diff-merges', 'on'], ['--diff-merges', 'combined'], ['-p']];
  const optionSets = [
    ...words.map(word => [word]),
    ...words.flatMap(first => words.map(second => [first, second])),
    ...few.flatMap(first => few.flatMap(second => [[first, paths, second], [first, second, paths]])),
  ];

  const states = ['clean', 'modified'];
  const cases = [];
  const seen = new Set();
  /** Run one row in every state; it is valid only when Git accepts it in all of them. */
  const record = async (command, tokens, extra = {}) => {
    const argv = [command, ...serialize(tokens)];
    // The diff-index -m prefix repeats rows whose first sampled word is -m.
    if (seen.has(argv.join('\0'))) return;
    seen.add(argv.join('\0'));
    const outcomes = [];
    for (const state of states) {
      await seedState(state);
      const result = git(argv);
      outcomes.push({ state, valid: classify(argv, state, result), status: result.signal ?? result.status, diagnostic: (result.stderr.split('\n').find(line => /^(BUG|fatal|error|usage):/.test(line)) ?? '').trim() });
    }
    const failure = outcomes.find(outcome => !outcome.valid);
    const acceptedIn = outcomes.filter(outcome => outcome.valid).map(outcome => outcome.state);
    cases.push({ command, tokens, argv, valid: !failure, ...(failure ? { status: failure.status, state: failure.state, diagnostic: failure.diagnostic } : {}), ...(failure && acceptedIn.length ? { acceptedIn } : {}), ...extra });
  };
  // A residual -h prints usage only after setup_revisions, whose merge-format check comes first.
  const withHelp = [
    [['-m'], paths, ['-h']], [['-h'], ['-m'], paths], [['--diff-merges', 'on'], paths, ['-h']],
    [['--diff-merges', 'm'], paths, ['-h']], [paths, ['-h']], [['-c'], paths, ['-h']], [paths, ['-m'], ['-h']],
  ];
  for (const form of forms) {
    for (const options of optionSets) await record(form.command, [...form.prefix, ...options, ...form.operands]);
    for (const options of withHelp) await record(form.command, [...form.prefix, ...options, ...form.operands]);
  }
  // A completion word exits when it is the last word before "--". The typed API accepts only the
  // sole word; other placements that Git accepts are a recorded restriction.
  for (const command of ['diff-files', 'diff-index', 'diff-tree']) {
    for (const helper of ['--git-completion-helper', '--git-completion-helper-all']) {
      await record(command, [[helper]]);
      await record(command, [['-r'], [helper]], { restricted: 'completion' });
      await record(command, [['-m'], [helper]], { restricted: 'completion' });
      await record(command, [[helper], operand('HEAD')]);
    }
  }

  const profile = `Git ${baseline}, LC_ALL=C; two-commit repository with a clean and with a modified worktree and index (valid only when both succeed); empty stdin`;
  // One case per line keeps the fixture small enough to review.
  const fixture = `{"profile":${JSON.stringify(profile)},"cases":[\n${cases.map(row => JSON.stringify(row)).join(',\n')}\n]}\n`;
  // Literal-type witnesses: a few accepted and refused rows per rule, kept small for the contract
  // type-check heap; every row is still compared with the runtime builder.
  const witness = (command, tokens) => {
    const row = cases.find(entry => entry.command === command && JSON.stringify(entry.tokens) === JSON.stringify(tokens));
    if (!row || row.restricted) throw new Error(`Missing witness ${command} ${JSON.stringify(tokens)}`);
    return row;
  };
  const head = operand('HEAD');
  const witnesses = [
    witness('diff-files', [['-m'], ['--combined-all-paths']]), witness('diff-files', [['--combined-all-paths'], ['-m']]),
    witness('diff-files', [['--diff-merges', 'on'], ['--combined-all-paths']]), witness('diff-files', [['--diff-merges', 'm'], ['--combined-all-paths']]),
    witness('diff-files', [['-c'], ['--combined-all-paths']]), witness('diff-files', [['--git-completion-helper']]),
    witness('diff-files', [['--git-completion-helper-all']]),
    witness('diff-index', [['--diff-merges', 'on'], ['--combined-all-paths'], head]), witness('diff-index', [['--diff-merges', 'm'], ['--combined-all-paths'], head]),
    witness('diff-index', [['--cc'], ['--combined-all-paths'], head]), witness('diff-index', [['-m'], ['-c'], ['--combined-all-paths'], head]),
    witness('diff-index', [['--git-completion-helper']]), witness('diff-index', [['--git-completion-helper-all']]),
    witness('diff-files', [['-m'], ['--combined-all-paths'], ['-h']]), witness('diff-files', [['-c'], ['--combined-all-paths'], ['-h']]),
    witness('diff-tree', [['-r'], ['-m'], ['--combined-all-paths'], ['-h'], operand('HEAD~1'), head]),
    witness('diff', [['-m'], ['--combined-all-paths']]), witness('diff', [['--diff-merges', 'm'], ['--combined-all-paths']]),
    witness('diff', [['--combined-all-paths'], ['-m']]), witness('diff', [['--cached'], ['--cc'], ['--combined-all-paths']]),
  ];
  const types = `// Generated by node scripts/diff-plumbing-merge-format-corpus.mjs from independent Git outcomes.
import type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';
type Check<T extends true> = T;
type Accepted<C extends 'diff' | 'diff-files' | 'diff-index' | 'diff-tree', A> = A extends readonly GitCommandArgument<C>[] ? ([CheckedCommandArguments<C, A, { integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern' }>] extends [never] ? false : true) : false;
export type NativeDiffPlumbingMergeFormatCases = readonly [\n` + witnesses.map(row => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n') + '\n];\n';
  for (const [path, content] of [['test/fixtures/diff-plumbing-merge-format-corpus.json', fixture], ['test/types/diff-plumbing-merge-format-corpus.ts', types]]) {
    const target = new URL(path, root);
    if (process.argv.includes('--check')) {
      if (await readFile(target, 'utf8').catch(() => '') !== content) throw new Error(`${path} is stale`);
    } else await writeFile(target, content);
  }
  console.log(`Generated/checked ${cases.length} independent diff/diff-files/diff-index/diff-tree merge-format outcomes.`);
} finally { await rm(directory, { recursive: true, force: true }); }
