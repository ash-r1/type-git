// Independent native oracle for the PARSE_OPT_LASTARG_DEFAULT options of branch (--contains,
// --no-contains, --with, --without, --merged and --no-merged) and tag (the same six and
// --points-at). parse-options' get_arg gives such
// an option the next word as its value whenever one follows, an option word or "--" included,
// and uses the default (HEAD) only when the option is the last word. A row records whether Git
// took the following word as the value: the diagnostic names it as a malformed object name, or
// the output equals that of the same value spelled attached (--contains=<word>). The typed API
// spells a bare tuple only as the last token, so a row whose next word became the value fixes a
// refusal. The rows witness the parse-options reading, not the closure.
//
//   node scripts/last-arg-default-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';
import { gitBaseline } from './upstream-baseline.mjs';

const baseline = await gitBaseline();

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const fixture = new URL('test/fixtures/last-arg-default-corpus.json', root);
const base = await mkdtemp(join(tmpdir(), 'type-git-last-arg-default-'));
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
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
function must(args, cwd = directory) {
  const result = git(args, cwd);
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}
const operand = (value) => ({ operand: value });
/** Spell tokens without importing production serialization: long values attach with '='. */
const serialize = (tokens) =>
  tokens.flatMap((token) => (!Array.isArray(token) ? [token.operand] : token.length === 1 ? token : [`${token[0]}=${token[1]}`]));

// main has one commit, side one more; both branch names are valid commits and patterns.
await writeFile(join(base, 'oracle-stdin'), '');
const version = git(['version'], base).stdout.trim();
if (version !== `git version ${baseline}`) throw new Error(`expected git version ${baseline}, got ${version}`);
must(['init', '-q', '-b', 'main', directory], base);
must(['commit', '-q', '--allow-empty', '-m', 'one']);
must(['branch', 'side']);
must(['switch', '-q', 'side']);
must(['commit', '-q', '--allow-empty', '-m', 'two']);
must(['switch', '-q', 'main']);
// v1 tags main, v2 tags side; both are valid commits and patterns.
must(['tag', 'v1', 'main']);
must(['tag', 'v2', 'side']);

const SCOPES = [
  {
    command: 'branch',
    options: ['--contains', '--no-contains', '--with', '--without', '--merged', '--no-merged'],
    /** The words that follow a bare option; none leaves it last. */
    following: [[], [['-a']], [['-r']], [['--list']], [operand('main')], [operand('side')], [operand('ma*')], [['--'], operand('side')], [['--merged']]],
    before: [[], [['-a']], [['-h']]],
  },
  {
    command: 'tag',
    options: ['--contains', '--no-contains', '--with', '--without', '--merged', '--no-merged', '--points-at'],
    following: [[], [['-l']], [['-n']], [['--list']], [operand('v1')], [operand('v2')], [operand('v*')], [['--'], operand('v2')], [['--merged']]],
    before: [[], [['-l']], [['-h']]],
  },
];

const cases = [];
for (const { command, options, following: followingWords, before: beforeWords } of SCOPES) {
  for (const option of options) {
    for (const following of followingWords) {
      for (const before of beforeWords) {
        if (before.length > 0 && following.length > 1) continue;
        const tokens = [...before, [option], ...following];
        const argv = [command, ...serialize(tokens)];
        const result = git(argv);
        const stderr = result.stderr.split('\n').filter((line) => line !== '');
        const diagnostic = stderr.find((line) => /^(fatal|error|usage):/.test(line)) ?? stderr[0] ?? '';
        const next = argv[argv.indexOf(option) + 1];
        let valueTaken = false;
        if (next !== undefined) {
          // tag --points-at quotes the word.
          if (diagnostic.endsWith(`malformed object name ${next}`) || diagnostic.endsWith(`malformed object name '${next}'`)) valueTaken = true;
          else if (result.status === 0) {
            // Same output as the attached spelling of the next word: Git read it as the value.
            const rest = argv.slice(argv.indexOf(option) + 2);
            const attached = git([command, ...argv.slice(1, argv.indexOf(option)), `${option}=${next}`, ...rest]);
            const separate = git([command, ...argv.slice(1, argv.indexOf(option)), `${option}=HEAD`, next, ...rest]);
            valueTaken = attached.status === 0 && attached.stdout === result.stdout && separate.stdout !== result.stdout;
          }
        }
        const help = result.status === 129 && result.stdout.startsWith('usage: ');
        cases.push({ command, tokens, argv, valid: result.status === 0 || help, status: result.status, diagnostic, valueTaken, ...(help ? { help } : {}) });
      }
    }
  }
}
await rm(base, { recursive: true, force: true });

const text = `${JSON.stringify({ git: baseline, cases }, null, 2)}\n`;
if (check) {
  if ((await readFile(fixture, 'utf8')) !== text) {
    console.error('test/fixtures/last-arg-default-corpus.json differs from the native outcomes');
    process.exit(1);
  }
  console.log(`Checked ${cases.length} LASTARG_DEFAULT outcomes.`);
} else {
  await writeFile(fixture, text);
  console.log(`Wrote ${cases.length} LASTARG_DEFAULT outcomes.`);
}
