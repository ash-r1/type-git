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
import { createRequire } from 'node:module';
import { createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join, sep } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import type {
  CredentialBridgeAdapter,
  CredentialBridgeRequest,
  CredentialBridgeSession,
} from '../core/adapters.js';
import { GitError } from '../core/types.js';

import { CREDENTIAL_ADDRESS_ENV, CREDENTIAL_TOKEN_ENV } from '../internal/credential-env.js';

export { CREDENTIAL_ADDRESS_ENV, CREDENTIAL_TOKEN_ENV };

/** Largest request the bridge reads from a helper (Git's requests are a few hundred bytes). */
const MAX_REQUEST_BYTES: number = 64 * 1024;
const TRAILING_CR: RegExp = /\r$/;
/** How long the bridge waits for a helper to send its request. */
const REQUEST_TIMEOUT_MS: number = 30_000;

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
  /**
   * Environment variables set for the helper process only (not for Git or the other programs it
   * runs), such as `ELECTRON_RUN_AS_NODE=1` so that an Electron executable runs as Node.js.
   * Names must be shell identifiers.
   */
  env?: Readonly<Record<string, string>>;
  /**
   * Why the executable cannot run the helper program, such as a Node.js single executable
   * application or a `deno compile` executable (they would start the application again).
   * `provider`, `password` and `token` then throw `GitError` kind `CapabilityMissing`.
   */
  unavailable?: string;
};

const SHELL_NAME: RegExp = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * The runtime that runs the helper for the current process: Node.js (and Electron, through
 * `ELECTRON_RUN_AS_NODE`), or Bun (also a `bun build --compile` executable, through `BUN_BE_BUN`).
 */
export function currentNodeRuntime(): CredentialHelperRuntime {
  // A single executable application runs its own program, whatever its arguments.
  const sea = nodeSeaModule();
  return {
    executable: process.execPath,
    evalArgs: ['-e'],
    // NODE_OPTIONS could preload a module that writes to stdout, which Git reads as the answer.
    // An Electron executable runs as Node.js only with ELECTRON_RUN_AS_NODE (and only when the
    // application keeps the RunAsNode fuse enabled).
    env: {
      NODE_OPTIONS: '',
      ...(process.versions.electron !== undefined ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
    },
    ...(sea?.isSea?.() === true
      ? {
          unavailable:
            'a Node.js single executable application cannot run the credential helper; pass ' +
            'a SocketCredentialBridge with a Node.js executable as the adapters credential',
        }
      : {}),
  };
}

/** `node:sea`, when this Node.js has it (20.12 and later), through any loader. */
function nodeSeaModule(): { isSea?: () => boolean } | undefined {
  type Sea = { isSea?: () => boolean };
  const builtin = (process as { getBuiltinModule?: (id: string) => Sea | undefined })
    .getBuiltinModule;
  try {
    if (typeof builtin === 'function') {
      return builtin('node:sea');
    }
    // Before 20.16 (no getBuiltinModule): a require function anchored anywhere loads builtins.
    return createRequire(process.execPath)('node:sea') as Sea;
  } catch {
    // Older than 20.12: no node:sea, and no supported single executable applications.
    return undefined;
  }
}

/**
 * Whether this Deno process is a `deno compile` executable. `Deno.build.standalone` exists
 * from Deno 2.3. Before it:
 * - a compiled local entry point lives in the virtual directory
 *   `<temporary directory>/deno-compile-<executable file name>`, so only a main module under
 *   that exact directory counts (a `deno run` script in a folder of that name elsewhere does
 *   not);
 * - a compiled remote entry point keeps its `https:` URL, which `deno run https://…` also
 *   shows, and the executable's name tells neither apart (`--output` can name it `deno`). A
 *   remote main module therefore counts, so that a compiled executable never starts itself
 *   again; `deno run https://…` before 2.3 passes its own `SocketCredentialBridge`.
 */
export function isDenoStandalone(
  deno: DenoGlobal | undefined,
  executablePath?: string,
  temporaryDirectory?: string,
): boolean {
  if (deno?.build?.standalone !== undefined) {
    return deno.build.standalone === true;
  }
  const main = deno?.mainModule;
  if (typeof main !== 'string') {
    return false;
  }
  if (!main.startsWith('file:')) {
    return true;
  }
  const fold = (path: string): string => (process.platform === 'win32' ? path.toLowerCase() : path);
  try {
    const name = basename(executablePath ?? process.execPath);
    const root = join(temporaryDirectory ?? tmpdir(), `deno-compile-${name}`);
    return fold(fileURLToPath(main)).startsWith(fold(root) + sep);
  } catch {
    // Without read or env permission the helper cannot start either; executable() reports it.
    return false;
  }
}

export type DenoGlobal = { build?: { standalone?: boolean }; mainModule?: string };

/** Deno, except a `deno compile` executable, which cannot run other programs. */
export function currentDenoRuntime(): CredentialHelperRuntime {
  const deno = (globalThis as { Deno?: DenoGlobal }).Deno;
  return {
    // Reading the deno executable path can need --allow-read, so only when a helper is used.
    executable: () => process.execPath,
    // `deno eval` runs with every permission, so the helper needs no flags.
    evalArgs: ['eval', '--no-config'],
    ...(isDenoStandalone(deno)
      ? {
          unavailable:
            'a deno compile executable cannot run the credential helper; pass a ' +
            'SocketCredentialBridge with a Deno or Node.js executable as the adapters credential',
        }
      : {}),
  };
}

/** Bun, also when the process is a `bun build --compile` executable. */
export function currentBunRuntime(): CredentialHelperRuntime {
  return { executable: process.execPath, evalArgs: ['-e'], env: { BUN_BE_BUN: '1' } };
}

function readRequest(socket: Socket): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    // A helper writes its whole request at once; a connection that sends nothing is dropped.
    socket.setTimeout(REQUEST_TIMEOUT_MS, () => {
      reject(new Error('credential request timed out'));
      socket.destroy();
    });
    socket.on('data', (chunk: Buffer) => {
      size += chunk.length;
      chunks.push(chunk);
      if (size > MAX_REQUEST_BYTES) {
        reject(new Error('credential request too large'));
        socket.destroy();
      }
    });
    socket.on('end', () => {
      socket.setTimeout(0);
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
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
    const { executable, unavailable } = this.runtime;
    if (unavailable !== undefined) {
      throw new GitError('CapabilityMissing', `credential: ${unavailable}`);
    }
    let program: string;
    try {
      program = typeof executable === 'string' ? executable : executable();
    } catch (error) {
      throw new GitError(
        'CapabilityMissing',
        `credential: cannot find the runtime executable for the credential helper: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    const words = [program, ...this.runtime.evalArgs, HELPER_PROGRAM, String(slot)];
    const assignments = Object.entries(this.runtime.env ?? {}).map(([name, value]) => {
      if (!SHELL_NAME.test(name)) {
        throw new TypeError(`credential helper: invalid environment variable name ${name}`);
      }
      return `${name}=${shellQuote(value)}`;
    });
    return `!cd / && ${[...assignments, ...words.map(shellQuote)].join(' ')}`;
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
