// Large Git LFS transfers through the built type-git (dist/) against a local LFS server
// (scripts/lfs-large-server.mjs): one object larger than 4 GiB by default, pushed with lfsPush
// and pulled with lfsPull, each first aborted part way and then completed. It checks that
//
// - an abort rejects with kind `Aborted` and leaves no git-lfs process and no Git process of the
//   work directory running (Git's descendants are stopped too), and the server has no object;
// - the complete transfer succeeds, onLfsProgress reports byte counts up to the object's size
//   (past 4 GiB), and the pulled file has the pushed content.
//
// Run after `pnpm build`, with git and git-lfs on PATH (Linux, macOS and Windows):
//
//   SIZE_MB=4200 WORK_DIR=<empty dir> node scripts/lfs-large-check.mjs
//
// SIZE_MB defaults to 4200 (4.1 GiB). The work directory needs about five times the size free
// (the file, the LFS store of the source, the server's copy, and the pulled object and file).
// The .github/workflows/lfs-large.yml workflow runs it by hand on the hosted runners. Exits
// with 1 when a check fails; every step is printed as one JSON line and written to
// <WORK_DIR>/results.json.
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statfsSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(HERE, '..', 'dist');
const importDist = (file) => import(pathToFileURL(path.join(DIST, file)).href);
const git = await importDist('index.js');
const lfs = await importDist('lfs/index.js');
const { createContext } = await importDist('adapters/node/index.js');

const WINDOWS = process.platform === 'win32';
const SIZE = Math.round(Number(process.env.SIZE_MB ?? 4200) * 1024 * 1024);
if (!Number.isSafeInteger(SIZE) || SIZE <= 0) {
  throw new Error(`SIZE_MB must be a positive number (got ${process.env.SIZE_MB})`);
}
const WORK = path.resolve(process.env.WORK_DIR ?? path.join(tmpdir(), 'type-git-lfs-large'));
// The aborted transfers are throttled so that the abort lands part way: about 20 seconds for
// the whole object, at least 1 MB/s.
const ABORT_RATE = Math.max(Math.floor(SIZE / 20), 1_000_000);
const PROXY_VARIABLES = ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy', 'ALL_PROXY'];

const results = [];
let failed = false;
function record(entry) {
  results.push(entry);
  console.log(JSON.stringify(entry));
}
function check(name, ok, detail = {}) {
  record({ check: name, ok, ...detail });
  if (!ok) {
    failed = true;
  }
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

rmSync(WORK, { recursive: true, force: true });
const home = path.join(WORK, 'home');
mkdirSync(home, { recursive: true });

// The file, the source's LFS store, the server's copy, and the pulled object and file.
const disk = statfsSync(WORK);
const available = Number(disk.bavail) * Number(disk.bsize);
if (available < 5 * SIZE) {
  check('the work directory has room for five copies of the object', false, {
    available,
    needed: 5 * SIZE,
  });
  writeFileSync(path.join(WORK, 'results.json'), `${JSON.stringify(results, null, 1)}\n`);
  console.log('FAILED', path.join(WORK, 'results.json'));
  process.exit(1);
}

// --- the LFS server -------------------------------------------------------------------------
const store = path.join(WORK, 'store');
const portFile = path.join(WORK, 'port');
const server = spawn(process.execPath, [path.join(HERE, 'lfs-large-server.mjs'), store, portFile], {
  stdio: 'inherit',
});
// A failure before the main try below (setting up Git, a failed read) still stops the server
// and writes the results.
process.on('uncaughtException', (error) => {
  server.kill();
  check('the check ran to the end', false, { error: String(error?.stack ?? error) });
  writeFileSync(path.join(WORK, 'results.json'), `${JSON.stringify(results, null, 1)}\n`);
  console.log('FAILED', path.join(WORK, 'results.json'));
  process.exit(1);
});
let serverExit;
server.on('exit', (code, signal) => {
  serverExit = signal ?? code;
});
server.on('error', (error) => {
  serverExit = error.message;
});
let text = '';
for (const deadline = Date.now() + 30_000; ; ) {
  // The server writes the file in one call; a read that fails while it does is tried again.
  try {
    text = readFileSync(portFile, 'utf8');
  } catch {
    // not written yet
  }
  if (text !== '') {
    break;
  }
  if (serverExit !== undefined || Date.now() > deadline) {
    server.kill();
    check('the LFS server listens', false, { exit: serverExit ?? 'no answer in 30 seconds' });
    writeFileSync(path.join(WORK, 'results.json'), `${JSON.stringify(results, null, 1)}\n`);
    console.log('FAILED', path.join(WORK, 'results.json'));
    process.exit(1);
  }
  await sleep(50);
}
const base = `http://127.0.0.1:${text}`;
const control = (rate) => fetch(`${base}/ctl?rate=${rate}`).then((r) => r.text());
const stats = () => fetch(`${base}/stats`).then((r) => r.json());

// --- Git configuration and helpers ------------------------------------------------------------
const slash = (p) => p.replaceAll('\\', '/');
writeFileSync(
  path.join(home, '.gitconfig'),
  [
    '[user]',
    '\tname = LFS large check',
    '\temail = lfs-large@example.com',
    '[filter "lfs"]',
    '\tclean = git-lfs clean -- %f',
    '\tsmudge = git-lfs smudge -- %f',
    '\tprocess = git-lfs filter-process',
    '\trequired = true',
    '[lfs]',
    `\turl = ${base}/lfs`,
    '[core]',
    '\tautocrlf = false',
    '',
  ].join('\n'),
);
const env = { ...process.env, HOME: home, USERPROFILE: home, GIT_CONFIG_NOSYSTEM: '1' };
for (const name of PROXY_VARIABLES) {
  delete env[name];
}
env.GIT_TERMINAL_PROMPT = '0';
const sh = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env });
const ctx = createContext({
  home,
  inheritEnv: { remove: PROXY_VARIABLES },
  env: { GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' },
});

function sha256(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(file)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')))
      .on('error', reject);
  });
}

/** Write SIZE bytes that do not repeat (a random block with a counter in each copy). */
async function writeLargeFile(file) {
  const block = randomBytes(64 * 1024 * 1024);
  const hash = createHash('sha256');
  const out = createWriteStream(file);
  // A write error (a full disk) rejects the wait in progress instead of ending the process.
  let failure;
  out.on('error', (error) => {
    failure = error;
  });
  const wait = (event) =>
    new Promise((resolve, reject) => {
      if (failure) {
        reject(failure);
        return;
      }
      const done = () => {
        out.off('error', fail);
        resolve();
      };
      const fail = (error) => {
        out.off(event, done);
        reject(error);
      };
      out.once(event, done);
      out.once('error', fail);
    });
  for (let written = 0, n = 0; written < SIZE; n++) {
    block.writeUInt32BE(n, 0);
    const chunk = Buffer.from(block.subarray(0, Math.min(block.length, SIZE - written)));
    hash.update(chunk);
    if (!out.write(chunk)) {
      await wait('drain');
    }
    written += chunk.length;
  }
  out.end();
  await wait('finish');
  return hash.digest('hex');
}

/**
 * The git-lfs processes, and the Git processes whose command line names the work directory,
 * that are running now. Nothing else on the runner runs git-lfs.
 */
function leftovers() {
  let rows;
  if (WINDOWS) {
    const json = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        'Get-CimInstance Win32_Process | Select-Object ProcessId,Name,CommandLine | ConvertTo-Json -Compress',
      ],
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    );
    rows = [JSON.parse(json)].flat().map((p) => ({
      pid: p.ProcessId,
      name: String(p.Name ?? ''),
      args: String(p.CommandLine ?? ''),
    }));
  } else {
    rows = execFileSync('ps', ['-A', '-o', 'pid=,stat=,comm=,args='], { encoding: 'utf8' })
      .split('\n')
      .map((line) => /^\s*(\d+)\s+(\S+)\s+(\S+)\s+(.*)$/.exec(line))
      .filter((m) => m !== null && !m[2].startsWith('Z'))
      .map((m) => ({ pid: Number(m[1]), name: path.basename(m[3]), args: m[4] }));
  }
  const work = [WORK, slash(WORK)];
  return rows
    .filter(({ name, args }) => {
      const program = name.toLowerCase().replace(/\.exe$/, '');
      if (program === 'git-lfs') {
        return true;
      }
      return program.startsWith('git') && work.some((dir) => args.includes(dir));
    })
    .map(({ pid, name, args }) => `${pid} ${name} ${args}`.slice(0, 200));
}

/** Wait up to 15 seconds for the leftovers to go. */
async function leftoversAfterAbort() {
  let left = leftovers();
  for (let i = 0; i < 30 && left.length > 0; i++) {
    await sleep(500);
    left = leftovers();
  }
  return left;
}

/** Run a transfer, aborting it once the server has moved a quarter of the object. */
async function abortedTransfer(name, counter, transfer) {
  await control(ABORT_RATE);
  const controller = new AbortController();
  const started = Date.now();
  const settled = transfer({ signal: controller.signal }).then(
    () => ({ ok: true }),
    (error) => ({ ok: false, error }),
  );
  let abortedAt;
  let done = false;
  settled.then(() => {
    done = true;
  });
  while (!done) {
    const moved = (await stats())[counter];
    if (moved >= SIZE / 4) {
      abortedAt = moved;
      controller.abort();
      break;
    }
    await sleep(50);
  }
  const outcome = await settled;
  const left = await leftoversAfterAbort();
  check(`${name}: rejects with kind Aborted`, !outcome.ok && outcome.error?.kind === 'Aborted', {
    abortedAtBytes: abortedAt,
    ms: Date.now() - started,
    kind: outcome.error?.kind,
    message: outcome.error ? String(outcome.error.message).split('\n')[0] : undefined,
  });
  check(`${name}: no git-lfs or Git process left`, left.length === 0, { left });
}

/** Run a transfer to the end and return the largest byte count onLfsProgress reported. */
async function completeTransfer(name, transfer) {
  await control(0);
  let maxBytes = 0;
  let events = 0;
  const started = Date.now();
  const outcome = await transfer({
    onLfsProgress: (progress) => {
      events++;
      maxBytes = Math.max(maxBytes, progress.bytesSoFar);
    },
  }).then(
    () => ({ ok: true }),
    (error) => ({ ok: false, error }),
  );
  check(`${name}: succeeds`, outcome.ok, {
    ms: Date.now() - started,
    message: outcome.error ? String(outcome.error.message).split('\n')[0] : undefined,
  });
  // git-lfs prints byte counts in decimal units with one or two significant decimals
  // (`4.4 GB`), so the last count is within a few per mille of the size, not equal to it.
  const reached = maxBytes >= SIZE * 0.99 && (SIZE <= 2 ** 32 || maxBytes > 2 ** 32);
  check(`${name}: progress reaches the object size`, reached, {
    maxBytes,
    events,
    size: SIZE,
  });
}

try {
  // --- a source repository with one large LFS file ------------------------------------------
  const origin = path.join(WORK, 'origin.git');
  const source = path.join(WORK, 'source');
  execFileSync('git', ['init', '-q', '--bare', origin], { env });
  sh(origin, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  execFileSync('git', ['init', '-q', source], { env });
  sh(source, 'checkout', '-q', '-b', 'main');
  sh(source, 'remote', 'add', 'origin', slash(origin));
  sh(source, 'lfs', 'track', '*.bin');
  let started = Date.now();
  const oid = await writeLargeFile(path.join(source, 'large.bin'));
  sh(source, 'add', '.gitattributes', 'large.bin');
  sh(source, 'commit', '-q', '-m', 'Add a large LFS file');
  record({
    step: 'prepared',
    platform: process.platform,
    size: SIZE,
    oid,
    ms: Date.now() - started,
    git: sh(source, '--version').trim(),
    lfs: sh(source, 'lfs', 'version').trim(),
  });
  const sourceRepo = await git.openRepo(ctx, source);
  const push = (opts) => lfs.lfsPush(sourceRepo, { remote: 'origin', ref: 'main', ...opts });

  // --- push: aborted, then complete ----------------------------------------------------------
  await abortedTransfer('lfsPush aborted at a quarter', 'rx', push);
  check('lfsPush aborted: the server has no object', !existsSync(path.join(store, oid)));
  await completeTransfer('lfsPush complete', push);
  const stored = path.join(store, oid);
  check(
    'lfsPush complete: the server has the whole object',
    existsSync(stored) && statSync(stored).size === SIZE,
    { storedSize: existsSync(stored) ? statSync(stored).size : 0 },
  );
  sh(source, 'push', '-q', '--no-verify', 'origin', 'main');

  // --- pull: aborted, then complete ----------------------------------------------------------
  const target = path.join(WORK, 'target');
  execFileSync('git', ['clone', '-q', slash(origin), target], {
    env: { ...env, GIT_LFS_SKIP_SMUDGE: '1' },
  });
  const targetRepo = await git.openRepo(ctx, target);
  const pull = (opts) => lfs.lfsPull(targetRepo, opts);
  await abortedTransfer('lfsPull aborted at a quarter', 'tx', pull);
  await completeTransfer('lfsPull complete', pull);
  started = Date.now();
  const pulled = path.join(target, 'large.bin');
  const pulledOid = existsSync(pulled) ? await sha256(pulled) : undefined;
  check('lfsPull complete: the file has the pushed content', pulledOid === oid, {
    pulledSize: existsSync(pulled) ? statSync(pulled).size : 0,
    ms: Date.now() - started,
  });
} catch (error) {
  check('the check ran to the end', false, { error: String(error?.stack ?? error) });
} finally {
  server.kill();
  writeFileSync(path.join(WORK, 'results.json'), `${JSON.stringify(results, null, 1)}\n`);
}
console.log(failed ? 'FAILED' : 'PASSED', path.join(WORK, 'results.json'));
process.exit(failed ? 1 : 0);
