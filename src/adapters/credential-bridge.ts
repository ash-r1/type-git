/**
 * Credential bridge shared by the Node.js, Bun and Deno adapters.
 *
 * Git runs `credential.helper` values that start with `!` through its shell. The helper command
 * changes to `/` (so no runtime configuration file of the repository is read), then runs the
 * current runtime with an inline program. That program reads Git's request from stdin, sends it
 * with a random token to a socket that the parent process listens on, and prints the answer.
 *
 * The socket is a Unix domain socket in a new private temporary directory, or a loopback TCP port
 * on Windows. Its address and token reach the helper through the environment, not the command
 * line, so audit events and process listings do not show the token.
 */

import { Buffer } from 'node:buffer';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import type {
  CredentialBridgeAdapter,
  CredentialBridgeRequest,
  CredentialBridgeSession,
} from '../core/adapters.js';

export const CREDENTIAL_ADDRESS_ENV = 'TYPE_GIT_CREDENTIAL_ADDRESS';
export const CREDENTIAL_TOKEN_ENV = 'TYPE_GIT_CREDENTIAL_TOKEN';

/** Largest request the bridge reads from a helper (Git's requests are a few hundred bytes). */
const MAX_REQUEST_BYTES: number = 64 * 1024;
const TRAILING_CR: RegExp = /\r$/;

/**
 * The helper program: runs under `node -e`, `bun -e` and `deno eval`. The last two arguments
 * are the slot (from the helper command) and the action (appended by Git). It uses only double
 * quotes, so the command can single-quote it for the shell.
 */
const HELPER_PROGRAM: string = [
  '(async()=>{',
  'const net=await import("node:net");',
  'const[slot,action]=process.argv.slice(-2);',
  `const e=process.env;const a=JSON.parse(e.${CREDENTIAL_ADDRESS_ENV});`,
  'let input="";process.stdin.setEncoding("utf8");for await(const c of process.stdin)input+=c;',
  'const s=net.connect({...a,allowHalfOpen:true});',
  `s.end(JSON.stringify({token:e.${CREDENTIAL_TOKEN_ENV},slot:Number(slot),action,input}));`,
  'let out="";s.setEncoding("utf8");s.on("data",c=>{out+=c});',
  'await new Promise((r,j)=>{s.on("end",r);s.on("error",j)});',
  'process.stdout.write(out)',
  '})().catch(()=>{process.exitCode=1})',
].join('');

/** Quote one word for a POSIX shell (Git runs `!` helpers with `sh`, also on Windows). */
function shellQuote(word: string): string {
  return `'${word.replace(/'/g, `'\\''`)}'`;
}

/** How the helper starts the current runtime. */
export type CredentialHelperRuntime = {
  /** The runtime executable, or a function that returns it (resolved when a helper is needed) */
  executable: string | (() => string);
  /** Arguments before the program text, such as `['-e']` or `['eval', '--no-config']` */
  evalArgs: readonly string[];
};

function readRequest(socket: Socket): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      data += chunk;
      if (data.length > MAX_REQUEST_BYTES) {
        reject(new Error('credential request too large'));
        socket.destroy();
      }
    });
    socket.on('end', () => resolve(data));
    socket.on('error', reject);
  });
}

function sameToken(given: unknown, expected: string): boolean {
  if (typeof given !== 'string' || given.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

function parseMessage(text: string): (CredentialBridgeRequest & { token: unknown }) | undefined {
  let message: unknown;
  try {
    message = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof message !== 'object' || message === null) {
    return undefined;
  }
  const { token, slot, action, input } = message as Record<string, unknown>;
  if (
    typeof slot !== 'number' ||
    !Number.isInteger(slot) ||
    typeof action !== 'string' ||
    typeof input !== 'string'
  ) {
    return undefined;
  }
  const lines = input.split('\n').map((line) => line.replace(TRAILING_CR, ''));
  const end = lines.indexOf('');
  return { token, slot, action, lines: end === -1 ? lines : lines.slice(0, end) };
}

function listenOn(server: Server, address: string | { host: string; port: number }): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    const done = (): void => {
      server.off('error', reject);
      resolve();
    };
    if (typeof address === 'string') {
      server.listen(address, done);
    } else {
      server.listen(address.port, address.host, done);
    }
  });
}

/** {@link CredentialBridgeAdapter} on `node:net`, for Node.js, Bun and Deno. */
export class SocketCredentialBridge implements CredentialBridgeAdapter {
  private readonly runtime: CredentialHelperRuntime;
  private readonly useTcp: boolean;

  public constructor(runtime: CredentialHelperRuntime, options?: { useTcp?: boolean }) {
    this.runtime = runtime;
    this.useTcp = options?.useTcp ?? process.platform === 'win32';
  }

  public helperCommand(slot: number): string {
    const { executable } = this.runtime;
    const words = [
      typeof executable === 'string' ? executable : executable(),
      ...this.runtime.evalArgs,
      HELPER_PROGRAM,
      String(slot),
    ];
    return `!cd / && ${words.map(shellQuote).join(' ')}`;
  }

  public async listen(
    answer: (request: CredentialBridgeRequest) => Promise<string[]>,
  ): Promise<CredentialBridgeSession> {
    const token = randomBytes(32).toString('hex');
    const sockets = new Set<Socket>();
    const server = createServer({ allowHalfOpen: true }, (socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
      socket.on('error', () => undefined);
      const serve = async (): Promise<void> => {
        try {
          const message = parseMessage(await readRequest(socket));
          if (message === undefined || !sameToken(message.token, token)) {
            socket.destroy();
            return;
          }
          const { token: _token, ...request } = message;
          const lines = await answer(request);
          socket.end(lines.map((line) => `${line}\n`).join(''));
        } catch {
          socket.destroy();
        }
      };
      serve().catch(() => socket.destroy());
    });
    server.on('error', () => undefined);

    let directory: string | undefined;
    let address: { path: string } | { host: string; port: number };
    if (this.useTcp) {
      await listenOn(server, { host: '127.0.0.1', port: 0 });
      const bound = server.address();
      if (bound === null || typeof bound === 'string') {
        server.close();
        throw new Error('credential bridge: no TCP address');
      }
      address = { host: '127.0.0.1', port: bound.port };
    } else {
      // mkdtemp creates the directory with mode 0700: only this user can reach the socket.
      directory = await mkdtemp(join(tmpdir(), 'type-git-cred-'));
      const path = join(directory, 's');
      try {
        await listenOn(server, path);
      } catch (error) {
        await rm(directory, { recursive: true, force: true });
        throw error;
      }
      address = { path };
    }
    server.unref();

    let closed: Promise<void> | undefined;
    return {
      env: {
        [CREDENTIAL_ADDRESS_ENV]: JSON.stringify(address),
        [CREDENTIAL_TOKEN_ENV]: token,
      },
      close: (): Promise<void> => {
        closed ??= (async () => {
          for (const socket of sockets) {
            socket.destroy();
          }
          await new Promise<void>((resolve) => server.close(() => resolve()));
          if (directory !== undefined) {
            await rm(directory, { recursive: true, force: true });
          }
        })();
        return closed;
      },
    };
  }
}
