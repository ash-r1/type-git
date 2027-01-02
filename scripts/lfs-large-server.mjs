// A minimal Git LFS server (batch API and basic transfers) for scripts/lfs-large-check.mjs.
// Objects are streamed to and from STORE. GET /ctl?rate=<bytes per second> throttles both
// directions (0 for no limit) and clears the counters; GET /stats returns the bytes received
// (rx) and sent (tx) since then.
//
//   node scripts/lfs-large-server.mjs <store-dir> <port-file>
//
// It runs as its own process so that a transfer never shares the check's event loop.
import { createHash } from 'node:crypto';
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import http from 'node:http';

const [store, portFile] = process.argv.slice(2);
if (!(store && portFile)) {
  console.error('usage: node scripts/lfs-large-server.mjs <store-dir> <port-file>');
  process.exit(2);
}
mkdirSync(store, { recursive: true });

let rate = 0;
let stats = { rx: 0, tx: 0 };

/** Wait as long as `bytes` take at the current rate. */
function throttle(bytes) {
  return rate > 0
    ? new Promise((resolve) => setTimeout(resolve, (bytes / rate) * 1000))
    : Promise.resolve();
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function upload(req, res, oid) {
  const temporary = `${store}/.tmp-${oid}-${process.hrtime.bigint()}`;
  const out = createWriteStream(temporary);
  const hash = createHash('sha256');
  out.on('error', () => {});
  req.on('data', (chunk) => {
    stats.rx += chunk.length;
    hash.update(chunk);
    req.pause();
    out.write(chunk);
    throttle(chunk.length).then(() => {
      // Checked after the wait: a 'drain' during it would be missed by a listener added later.
      if (out.writableNeedDrain) {
        out.once('drain', () => req.resume());
      } else {
        req.resume();
      }
    });
  });
  req.on('end', () => {
    out.end((error) => {
      if (error) {
        try {
          unlinkSync(temporary);
        } catch {
          // already gone
        }
        res.writeHead(507);
        res.end(`write failed: ${error.message}`);
        return;
      }
      if (hash.digest('hex') !== oid) {
        unlinkSync(temporary);
        res.writeHead(422);
        res.end('hash mismatch');
        return;
      }
      renameSync(temporary, `${store}/${oid}`);
      res.end();
    });
  });
  req.on('close', () => {
    if (!req.complete) {
      out.destroy();
      try {
        unlinkSync(temporary);
      } catch {
        // already gone
      }
    }
  });
}

async function download(res, oid) {
  const path = `${store}/${oid}`;
  res.writeHead(200, { 'content-length': statSync(path).size });
  const stream = createReadStream(path, { highWaterMark: 1 << 20 });
  for await (const chunk of stream) {
    stats.tx += chunk.length;
    await throttle(chunk.length);
    // A 'close' during the wait has fired already, so the wait below would never end.
    if (res.destroyed) {
      stream.destroy();
      return;
    }
    if (!res.write(chunk)) {
      await new Promise((resolve) => {
        const done = () => {
          res.off('drain', done);
          res.off('close', done);
          resolve();
        };
        res.once('drain', done);
        res.once('close', done);
      });
    }
    if (res.destroyed) {
      stream.destroy();
      return;
    }
  }
  res.end();
}

const server = http.createServer(async (req, res) => {
  req.on('error', () => {});
  res.on('error', () => {});
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  if (url.pathname === '/ctl') {
    rate = Number(url.searchParams.get('rate') ?? 0);
    stats = { rx: 0, tx: 0 };
    res.end('ok');
    return;
  }
  if (url.pathname === '/stats') {
    res.end(JSON.stringify(stats));
    return;
  }
  if (url.pathname === '/lfs/objects/batch' && req.method === 'POST') {
    const body = JSON.parse(await readBody(req));
    const href = `http://127.0.0.1:${server.address().port}/obj/`;
    const objects = body.objects.map(({ oid, size }) => {
      const have = existsSync(`${store}/${oid}`);
      if (body.operation === 'upload') {
        return have ? { oid, size } : { oid, size, actions: { upload: { href: href + oid } } };
      }
      return have
        ? { oid, size, actions: { download: { href: href + oid } } }
        : { oid, size, error: { code: 404, message: 'Object does not exist' } };
    });
    res.setHeader('content-type', 'application/vnd.git-lfs+json');
    res.end(JSON.stringify({ transfer: 'basic', objects }));
    return;
  }
  const oid = /^\/obj\/([0-9a-f]{64})$/.exec(url.pathname)?.[1];
  if (oid && req.method === 'PUT') {
    upload(req, res, oid);
    return;
  }
  if (oid && req.method === 'GET' && existsSync(`${store}/${oid}`)) {
    await download(res, oid);
    return;
  }
  res.writeHead(404);
  res.end();
});

server.listen(0, '127.0.0.1', () => writeFileSync(portFile, String(server.address().port)));
