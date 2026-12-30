/**
 * Minimal Git LFS server for tests.
 *
 * Implements the parts of the Git LFS API that `git lfs push`, `fetch`, `pull` and smudge use:
 * the batch API with the `basic` transfer adapter, object upload and download, and a `404` for
 * the locking API so that lock verification is skipped. Objects are kept in memory.
 *
 * Serving real HTTP (instead of a `file://` remote, which Git LFS handles with its standalone
 * agent and reports as 0 bytes transferred) makes Git LFS print the byte counts and progress it
 * prints against a real server.
 */

import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

type BatchObject = { oid: string; size: number };
type BatchRequest = { operation: 'upload' | 'download'; objects: BatchObject[] };

export type LfsTestServer = {
  /** Value for `lfs.url`, e.g. `http://127.0.0.1:12345/repo.git/info/lfs`. */
  url: string;
  /** Objects stored on the server, by OID. */
  objects: Map<string, Uint8Array>;
  /** `METHOD path` of every request received, in order. */
  requests: string[];
  /**
   * A failure to simulate, read on each request: `cut-upload` and `cut-download` drop the
   * connection of an object transfer (a download after its first 64 KiB), `corrupt-download`
   * changes one byte of every object sent, and `store-full` answers every uploaded object with a
   * 507 error in the batch response. `stall-upload` drops an uploaded object and never answers,
   * and `stall-download` sends the first 64 KiB of an object and then nothing more, both until
   * the client closes the connection (see `stalled`).
   */
  fault:
    | 'cut-upload'
    | 'cut-download'
    | 'corrupt-download'
    | 'store-full'
    | 'stall-upload'
    | 'stall-download'
    | undefined;
  /** How many object transfers a `stall-*` fault holds whose connection is still open. */
  readonly stalled: number;
  close: () => Promise<void>;
};

const OID_PATH = /^\/objects\/([0-9a-f]{64})$/;
const LFS_JSON = 'application/vnd.git-lfs+json';

async function readBody(req: IncomingMessage): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Uint8Array);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

export async function startLfsServer(): Promise<LfsTestServer> {
  const objects = new Map<string, Uint8Array>();
  const requests: string[] = [];
  let base = '';
  const state: { fault: LfsTestServer['fault'] } = { fault: undefined };
  let stalled = 0;
  /** Counts a held transfer until its connection closes. */
  const hold = (req: IncomingMessage): void => {
    stalled += 1;
    req.socket.once('close', () => {
      stalled -= 1;
    });
  };

  const server: Server = createServer((req, res) => {
    void (async () => {
      const path = req.url ?? '';
      requests.push(`${req.method} ${path}`);
      if (state.fault === 'cut-upload' && req.method === 'PUT') {
        req.socket.destroy();
        return;
      }
      if (state.fault === 'stall-upload' && req.method === 'PUT') {
        hold(req);
        // Read and drop the object, so that the client's close is noticed; never answer.
        req.resume();
        return;
      }
      const body = await readBody(req);

      if (req.method === 'POST' && path === '/repo.git/info/lfs/objects/batch') {
        const batch = JSON.parse(Buffer.from(body).toString('utf8')) as BatchRequest;
        const result = batch.objects.map(({ oid, size }) => {
          const href = `${base}/objects/${oid}`;
          if (batch.operation === 'upload' && state.fault === 'store-full') {
            return { oid, size, error: { code: 507, message: 'Insufficient Storage' } };
          }
          if (batch.operation === 'upload') {
            // An object the server already has needs no action, so it is not uploaded again.
            return objects.has(oid) ? { oid, size } : { oid, size, actions: { upload: { href } } };
          }
          return objects.has(oid)
            ? { oid, size, actions: { download: { href } } }
            : { oid, size, error: { code: 404, message: 'Object does not exist' } };
        });
        res.writeHead(200, { 'content-type': LFS_JSON });
        res.end(JSON.stringify({ transfer: 'basic', objects: result }));
        return;
      }

      const match = OID_PATH.exec(path);
      const oid = match?.[1];
      if (oid !== undefined && req.method === 'PUT') {
        objects.set(oid, body);
        res.writeHead(200);
        res.end();
        return;
      }
      const stored = oid === undefined ? undefined : objects.get(oid);
      if (stored !== undefined && req.method === 'GET') {
        res.writeHead(200, {
          'content-type': 'application/octet-stream',
          'content-length': stored.length,
        });
        if (state.fault === 'cut-download') {
          res.write(stored.subarray(0, 65536), () => res.socket?.destroy());
          return;
        }
        if (state.fault === 'stall-download') {
          hold(req);
          res.write(stored.subarray(0, 65536));
          return;
        }
        if (state.fault === 'corrupt-download') {
          const changed = Uint8Array.from(stored);
          changed[0] = (changed[0] ?? 0) ^ 0xff;
          res.end(changed);
          return;
        }
        res.end(stored);
        return;
      }

      res.writeHead(404, { 'content-type': LFS_JSON });
      res.end(JSON.stringify({ message: 'Not found' }));
    })().catch((error: unknown) => {
      res.writeHead(500, { 'content-type': LFS_JSON });
      res.end(JSON.stringify({ message: String(error) }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;

  return {
    url: `${base}/repo.git/info/lfs`,
    objects,
    requests,
    get fault() {
      return state.fault;
    },
    set fault(value) {
      state.fault = value;
    },
    get stalled() {
      return stalled;
    },
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}
