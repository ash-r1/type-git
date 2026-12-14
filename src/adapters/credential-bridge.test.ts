import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { describe, expect, it } from 'vitest';
import {
  currentBunRuntime,
  currentDenoRuntime,
  currentNodeRuntime,
  SocketCredentialBridge,
} from './credential-bridge.js';

describe('SocketCredentialBridge.helperCommand', () => {
  it('sets the runtime variables for the helper process only', () => {
    const bridge = new SocketCredentialBridge({
      executable: '/opt/app/My App',
      evalArgs: ['-e'],
      env: { ELECTRON_RUN_AS_NODE: '1' },
    });
    const command = bridge.helperCommand(3);
    expect(command.startsWith("!cd / && ELECTRON_RUN_AS_NODE='1' '/opt/app/My App' '-e' '")).toBe(
      true,
    );
    expect(command.endsWith(" '3'")).toBe(true);
  });

  it('refuses a variable name that the shell would not read as an assignment', () => {
    const bridge = new SocketCredentialBridge({
      executable: 'node',
      evalArgs: ['-e'],
      env: { 'A;B': '1' },
    });
    expect(() => bridge.helperCommand(0)).toThrow(TypeError);
  });

  it('runs Electron as Node.js and a compiled Bun executable as Bun', () => {
    expect(currentBunRuntime().env).toEqual({ BUN_BE_BUN: '1' });
    expect(currentNodeRuntime().env).toEqual({
      NODE_OPTIONS: '',
      ...(process.versions.electron === undefined ? {} : { ELECTRON_RUN_AS_NODE: '1' }),
    });
    expect(currentNodeRuntime().unavailable).toBeUndefined();
  });

  it('refuses a runtime that cannot run the helper program', () => {
    const bridge = new SocketCredentialBridge({
      executable: '/opt/app/app',
      evalArgs: ['-e'],
      unavailable: 'a single executable application',
    });
    expect(() => bridge.helperCommand(0)).toThrow(
      expect.objectContaining({ kind: 'CapabilityMissing' }),
    );
    const failing = new SocketCredentialBridge({
      executable: () => {
        throw new Error('permission denied');
      },
      evalArgs: ['eval'],
    });
    expect(() => failing.helperCommand(0)).toThrow(/permission denied/);
  });

  it.skipIf(process.platform === 'win32')(
    'is a shell command that passes the variables to the runtime',
    () => {
      const bridge = new SocketCredentialBridge({
        executable: process.execPath,
        evalArgs: ['-e'],
        env: { TYPE_GIT_TEST_MARK: "it's set" },
      });
      // Run what Git would run, with a program that prints the variable instead of the helper.
      const command = bridge
        .helperCommand(0)
        .slice(1)
        .replace(/'-e' '.*' '0'$/s, `'-e' 'process.stdout.write(process.env.TYPE_GIT_TEST_MARK)'`);
      expect(execFileSync('sh', ['-c', command]).toString()).toBe("it's set");
    },
  );
});

describe('currentDenoRuntime', () => {
  const run = (deno: unknown) => {
    const saved = (globalThis as { Deno?: unknown }).Deno;
    (globalThis as { Deno?: unknown }).Deno = deno;
    try {
      return currentDenoRuntime().unavailable;
    } finally {
      (globalThis as { Deno?: unknown }).Deno = saved;
    }
  };

  it('refuses a deno compile executable, also before Deno 2.3', () => {
    expect(run({ build: { standalone: true } })).toBeDefined();
    expect(run({ build: {}, mainModule: 'file:///tmp/deno-compile-app/main.ts' })).toBeDefined();
    expect(run({ build: {}, mainModule: 'file:///B:/deno-compile-app/main.ts' })).toBeDefined();
  });

  it('accepts deno run', () => {
    expect(
      run({ build: { standalone: false }, mainModule: 'file:///work/main.ts' }),
    ).toBeUndefined();
    expect(run({ build: {}, mainModule: 'file:///work/main.ts' })).toBeUndefined();
  });
});
