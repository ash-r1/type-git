// Independent native oracle for dash words after --end-of-options in `log` and `stash show`.
// Every word before "--" is then a revision word. The repository holds a ref for each dash word
// that check_refname_format allows, so Git accepts those rows, and packed-refs lines (written by
// hand, bypassing the ref checks) under every repo_dwim_ref rule for each word it refuses, to show
// that even such entries cannot name it. The rows pin the words type-git refuses itself and the
// ones it must accept.
//
//   node scripts/end-of-options-dash-word-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, openSync, rmSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';
import { gitBaseline } from './upstream-baseline.mjs';

const baseline = await gitBaseline();

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const fixture = new URL('test/fixtures/end-of-options-dash-word-corpus.json', root);
const base = await mkdtemp(join(tmpdir(), 'type-git-eoo-dash-'));
const seed = join(base, 'seed');
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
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
const operand = (value) => ({ operand: value });
const serialize = (tokens) => tokens.flatMap((token) => (Array.isArray(token) ? token : [token.operand]));

/** Dash words that check_refname_format refuses (no ref can hold them). */
const REFUSED = ['-x y', '-x\\y', '-x*', '-x?', '-x[', '-x.lock', '-x/', '-x//y', '-x/.y', '-x.lock/y', '-x\ty', '- '];
/** Dash words that a ref can hold, and words whose revision syntax type-git leaves to Git. */
const ALLOWED = ['-x', '-r.', '-y/z', '-x.y', '-x.locky', '-x@y', '-x-y', '--x'];
const SYNTAX = ['-x^{/a b}', '-x@{1 day ago}', '-x~1', '-x^0', '-x:a b', '-x..-x', '-x^{/a.}'];
const E = ['--end-of-options'];
const SHAPES = {
  log: (word) => [
    [E, operand(word)],
    [E, operand('HEAD'), operand(word)],
    [E, operand(word), ['--'], operand('a')],
    [E, operand(word), ['--']],
    [E, ['--'], operand(word)],
    [['--ignore-missing'], E, operand(word)],
    [['--ignore-missing'], E, operand(word), ['--']],
  ],
  'stash show': (word) => [
    [E, operand(word)],
    [E, operand('stash@{0}'), operand(word)],
    [['-p'], E, operand(word)],
    [E, operand(word), ['--']],
    [E, ['--'], operand(word)],
    [['--ignore-missing'], E, operand(word)],
  ],
};
const RULES = [
  [/^fatal: option '[^']*' must come before non-option arguments$/, 'unresolvable-dash-word'],
  [/^fatal: bad revision '[^']*'$/, 'unresolvable-dash-word'],
  [/^fatal: ambiguous argument '[^']*': unknown revision or path not in the working tree\.$/, 'unresolvable-dash-word'],
];
/** Outcomes decided by the repository: revision syntax that names no object here. */
const DELEGATED = [
  /^(?:error|fatal): [^\n]* is not a valid reference$/,
  /^fatal: log for '[^']*' only has /,
  /^fatal: bad revision '[^']*'$/,
  /^fatal: option '[^']*' must come before non-option arguments$/,
  /^(?:error: )?Too many revisions specified:/,
  /^fatal: ambiguous argument /,
];

await writeFile(join(base, 'oracle-stdin'), '');
const version = git(['version'], base).stdout.trim();
if (version !== `git version ${baseline}`) throw new Error(`expected git version ${baseline}, got ${version}`);
git(['init', '-q', '-b', 'main', seed], base);
await writeFile(join(seed, 'a'), 'a\n');
git(['add', 'a'], seed);
git(['commit', '-q', '-m', 'one'], seed);
const head = git(['rev-parse', 'HEAD'], seed).stdout.trim();
// Describe-shaped words (<name>-<n>-g<abbrev of HEAD>, the shape get_describe_name resolves):
// Git 2.56.1 resolves one whose <name> a ref may hold, without a ref of that name, but refuses one
// whose <name> check_refname_format refuses, as type-git does.
const abbrev = git(['rev-parse', '--short', 'HEAD'], seed).stdout.trim();
REFUSED.push(`-x y-1-g${abbrev}`, `-a/.b-1-g${abbrev}`, `-x.lock/y-1-g${abbrev}`);
/** A describe-shaped word that Git resolves although no ref has its name (a positive control). */
const DESCRIBED = [`-x-1-g${abbrev}`];
/** The names repo_dwim_ref tries for a word (refs.c ref_rev_parse_rules). */
const dwim = (word) => [word, `refs/${word}`, `refs/tags/${word}`, `refs/heads/${word}`, `refs/remotes/${word}`, `refs/remotes/${word}/HEAD`];
for (const word of ALLOWED) {
  // A word that ends in '.' can be held only inside a longer name.
  const ref = word.endsWith('.') ? `refs/remotes/${word}/HEAD` : `refs/heads/${word}`;
  if (git(['update-ref', ref, head], seed).status !== 0) throw new Error(`cannot create ${ref}`);
}
for (const word of REFUSED) {
  for (const name of dwim(word).slice(1)) {
    if (git(['check-ref-format', name], seed).status === 0) throw new Error(`${name} is a valid ref name`);
  }
}
await writeFile(join(seed, 'a'), 'a\nchanged\n');
if (git(['stash', '-q'], seed).status !== 0) throw new Error('Cannot seed the stash');
git(['pack-refs', '--all'], seed);
// packed-refs is a sorted file: keep the header and sort the entries by name, as Git writes them.
const packed = join(seed, '.git', 'packed-refs');
const [header, ...entries] = (await readFile(packed, 'utf8')).split('\n').filter((line) => line !== '');
const lines = [...entries, ...REFUSED.flatMap((word) => dwim(word).slice(1).map((name) => `${head} ${name}`))];
const name = (line) => Buffer.from(line.slice(line.indexOf(' ') + 1));
lines.sort((left, right) => Buffer.compare(name(left), name(right)));
await writeFile(packed, `${[header, ...lines].join('\n')}\n`);

const cases = [];
const unexpected = [];
for (const [command, shapes] of Object.entries(SHAPES)) {
  for (const word of [...REFUSED, ...ALLOWED, ...DESCRIBED, ...SYNTAX]) {
    for (const tokens of shapes(word)) {
      const argv = [...command.split(' '), ...serialize(tokens)];
      rmSync(directory, { recursive: true, force: true });
      cpSync(seed, directory, { recursive: true });
      const result = git(argv);
      const lines = result.stderr.split('\n').filter((line) => line !== '');
      const first = lines.find((line) => /^(fatal|error|usage):/.test(line)) ?? lines[0] ?? '';
      const syntax = SYNTAX.includes(word);
      const site = result.status === 0 || syntax ? undefined : RULES.find(([pattern]) => pattern.test(first))?.[1];
      const delegated = result.status !== 0 && site === undefined && syntax && DELEGATED.some((pattern) => pattern.test(first));
      if (result.status !== 0 && site === undefined && !delegated) unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
      if (site && !REFUSED.includes(word)) unexpected.push(`${JSON.stringify(argv)}: a ref holds ${word}, yet ${first}`);
      cases.push({ command, tokens, argv, valid: result.status === 0, delegated, status: result.status, diagnostic: first, ...(site ? { site } : {}) });
    }
  }
}
await rm(base, { recursive: true, force: true });
if (unexpected.length > 0) throw new Error(`Unexpected outcomes:\n${unexpected.slice(0, 40).join('\n')}`);

const text = `${JSON.stringify({ git: baseline, cases }, null, 2)}\n`;
if (check) {
  if ((await readFile(fixture, 'utf8')) !== text) {
    console.error('test/fixtures/end-of-options-dash-word-corpus.json differs from the native outcomes');
    process.exit(1);
  }
  console.log(`Checked ${cases.length} --end-of-options dash-word outcomes.`);
} else {
  await writeFile(fixture, text);
  console.log(`Wrote ${cases.length} --end-of-options dash-word outcomes.`);
}
