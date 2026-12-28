/**
 * Which descendants the Node adapter stops with the process it stops (see
 * `internal/process-tree.ts`). POSIX only: on Windows the adapter signals only the process.
 */

import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { NodeExecAdapter } from './exec.js';

/** Whether `pid` is a live process (a zombie that nobody reaps does not count). */
function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    const state = execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' });
    return state.trim() !== '' && !state.trim().startsWith('Z');
  } catch {
    return false;
  }
}

async function waitUntil(condition: () => boolean, ms: number): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (condition()) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return condition();
}

// `sh` prints the pid of a background `sleep` and waits for it.
const IN_GROUP = 'sleep 30 & echo $!; wait';
// The background process leaves the process group, as a daemon does, before it prints its pid.
const OUT_OF_GROUP = `perl -e '$| = 1; setpgrp(0, 0); print "$$\\n"; exec @ARGV' sleep 30 & wait`;

describe.skipIf(process.platform === 'win32')('NodeExecAdapter descendants', () => {
  const adapter = new NodeExecAdapter();
  const started: number[] = [];

  afterEach(() => {
    for (const pid of started.splice(0)) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // Already stopped.
      }
    }
  });

  /** Run `script` with spawn() and abort once it prints the pid of its background process. */
  async function abortAfterPid(script: string): Promise<number> {
    const controller = new AbortController();
    let pid = 0;
    const result = await adapter.spawn(
      { argv: ['sh', '-c', script], signal: controller.signal },
      {
        onStdout: (chunk) => {
          pid = Number.parseInt(chunk, 10);
          started.push(pid);
          controller.abort();
        },
      },
    );
    expect(result.aborted).toBe(true);
    expect(pid).toBeGreaterThan(0);
    return pid;
  }

  it('stops the descendants in the process group on abort', async () => {
    const pid = await abortAfterPid(IN_GROUP);
    expect(await waitUntil(() => !isRunning(pid), 2000)).toBe(true);
  });

  it('leaves a descendant that left the process group running', async () => {
    const pid = await abortAfterPid(OUT_OF_GROUP);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(isRunning(pid)).toBe(true);
  });

  it('leaves running a process that a command left behind before it exited', async () => {
    const controller = new AbortController();
    const result = await adapter.spawn({
      argv: ['sh', '-c', 'sleep 30 >/dev/null 2>&1 & echo $!'],
      signal: controller.signal,
    });
    const pid = Number.parseInt(result.stdout, 10);
    started.push(pid);
    // The call has settled, so the abort reaches nothing; `signalWithGroupDescendants` is not
    // called for a reaped child (its unit test covers `running: false`).
    controller.abort();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(isRunning(pid)).toBe(true);
  });

  it.each([
    'abort',
    'kill',
    'dispose',
  ] as const)('stops the descendants of a streaming handle on %s', async (how) => {
    const controller = new AbortController();
    const handle = adapter.spawnStreaming({
      argv: ['sh', '-c', IN_GROUP],
      signal: controller.signal,
    });
    let pid = 0;
    for await (const line of handle.stdout) {
      pid = Number.parseInt(line, 10);
      started.push(pid);
      break;
    }
    expect(pid).toBeGreaterThan(0);
    const stopping = Date.now();
    if (how === 'abort') {
      controller.abort();
      await handle.wait();
    } else if (how === 'kill') {
      handle.kill();
      await handle.wait();
    } else {
      await handle[Symbol.asyncDispose]();
    }
    // Without the descendants stopped, the handle waits for the output they hold open.
    expect(Date.now() - stopping).toBeLessThan(5000);
    expect(await waitUntil(() => !isRunning(pid), 2000)).toBe(true);
  });
});
