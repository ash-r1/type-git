/**
 * Which descendants the Node adapter stops with the process it stops (see
 * `internal/process-tree.ts` and `internal/windows-descendants.ts`).
 */

import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LIST_ATTEMPTS, LIST_TIMEOUT_SECONDS } from '../../internal/windows-descendants.js';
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

  it('leaves running a Git background process that stays in the process group', async () => {
    // Before Git 2.55, `git fsmonitor--daemon` stays in the group of the Git that started it, and
    // stays its child while that Git runs. A shell script named like it, run with `git` as argv[0],
    // stands for it; a `sleep` in the group stands for a helper.
    const dir = mkdtempSync(join(tmpdir(), 'tg-daemon-'));
    // It writes its pid once it runs as `git fsmonitor--daemon`: until the exec, the process still
    // looks like the shell that forked it, which the abort would end as a helper (a slow machine
    // can abort in between).
    writeFileSync(join(dir, 'fsmonitor--daemon'), 'echo $$ > pid; while :; do sleep 1; done\n');
    try {
      const controller = new AbortController();
      let pids: number[] = [];
      const result = await adapter.spawn(
        {
          argv: [
            'bash',
            '-c',
            `cd '${dir}' || exit 1; (exec -a git sh fsmonitor--daemon) & sleep 30 & h=$!; ` +
              `i=0; until [ -s pid ] || [ $i -ge 200 ]; do sleep 0.05; i=$((i+1)); done; ` +
              `echo "$(cat pid) $h"; wait`,
          ],
          signal: controller.signal,
        },
        {
          onStdout: (chunk) => {
            pids = chunk.trim().split(' ').map(Number);
            started.push(...pids);
            controller.abort();
          },
        },
      );
      expect(result.aborted).toBe(true);
      const [daemon = 0, helper = 0] = pids;
      expect(await waitUntil(() => !isRunning(helper), 2000)).toBe(true);
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(isRunning(daemon)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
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

/** Whether `pid` is a live process, by `process.kill(pid, 0)` (Windows has no zombies). */
function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// On Windows the adapter ends the process, then Windows PowerShell ends the descendants created
// while it ran (see `internal/windows-descendants.ts`), without waiting for it.
describe.runIf(process.platform === 'win32')('NodeExecAdapter descendants on Windows', () => {
  const adapter = new NodeExecAdapter();
  // Processes the test started directly; ended through their handles, never by a bare pid that
  // may have been reused.
  const owned: ChildProcess[] = [];
  // The cleaner lists the processes up to LIST_ATTEMPTS times, each for up to LIST_TIMEOUT_SECONDS
  // and a second apart: a listing can be that slow while the WMI process provider starts.
  const cleanerBudget = LIST_ATTEMPTS * (LIST_TIMEOUT_SECONDS + 1) * 1000 + 10_000;
  // Outlives the wait for the cleaner, so that a process ends within it only when it was ended.
  const keepAlive = `setTimeout(() => {}, ${cleanerBudget + 60_000})`;
  // Starts a grandchild that outlives its parent, prints its pid and waits. Detached, so that it
  // leaves the job object of its parent's libuv, which would end it with its parent anyway (Git
  // does not put its children in one).
  const withGrandchild = `const c = require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(keepAlive)}], { stdio: 'ignore', detached: true }); console.log(c.pid); ${keepAlive}`;
  /**
   * Whether `pid` ended within the cleaner's budget; when it did not, what Windows reports about it
   * (parent, creation time against the stop, and how long a listing takes now), to tell a listing
   * that failed from a process the creation-time window left out.
   */
  async function ended(pid: number, stoppedAt: number): Promise<string> {
    if (await waitUntil(() => !isAlive(pid), cleanerBudget)) {
      return 'ended';
    }
    const powershell = `${process.env.SystemRoot}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
    const script = [
      '$t = Get-Date',
      `$p = Get-CimInstance -ClassName Win32_Process -Filter 'ProcessId=${pid}' -OperationTimeoutSec 20`,
      "'parent ' + $p.ParentProcessId + ', created ' + $p.CreationDate.ToUniversalTime().ToString('o') + ', listed in ' + ((Get-Date) - $t).TotalMilliseconds + ' ms'",
    ].join('\n');
    let report: string;
    try {
      report = execFileSync(
        powershell,
        [
          '-NoLogo',
          '-NoProfile',
          '-NonInteractive',
          '-EncodedCommand',
          Buffer.from(script, 'utf16le').toString('base64'),
        ],
        { encoding: 'utf8', windowsHide: true },
      ).trim();
    } catch (error) {
      report = `listing failed: ${error}`;
    }
    return `still running: ${report}; stopped ${new Date(stoppedAt).toISOString()}`;
  }

  afterEach(() => {
    for (const child of owned.splice(0)) {
      child.kill();
    }
  });

  it(
    'ends the descendants of an aborted process and leaves other processes running',
    async () => {
      // A process of the test's own, not a descendant of the aborted one.
      const sibling = spawn(process.execPath, ['-e', keepAlive], { stdio: 'ignore' });
      owned.push(sibling);
      const controller = new AbortController();
      let pid = 0;
      let stoppedAt = 0;
      const result = await adapter.spawn(
        { argv: [process.execPath, '-e', withGrandchild], signal: controller.signal },
        {
          onStdout: (chunk) => {
            pid = Number.parseInt(chunk, 10);
            stoppedAt = Date.now();
            controller.abort();
          },
        },
      );
      expect(result.aborted).toBe(true);
      expect(pid).toBeGreaterThan(0);
      expect(await ended(pid, stoppedAt)).toBe('ended');
      expect(sibling.pid !== undefined && isAlive(sibling.pid)).toBe(true);
    },
    cleanerBudget + 10_000,
  );

  it.each(['kill', 'dispose'] as const)(
    'ends the descendants of a streaming handle on %s',
    async (how) => {
      const handle = adapter.spawnStreaming({ argv: [process.execPath, '-e', withGrandchild] });
      let pid = 0;
      for await (const line of handle.stdout) {
        pid = Number.parseInt(line, 10);
        break;
      }
      expect(pid).toBeGreaterThan(0);
      if (how === 'kill') {
        handle.kill();
      } else {
        await handle[Symbol.asyncDispose]();
      }
      expect(await ended(pid, Date.now())).toBe('ended');
    },
    cleanerBudget + 10_000,
  );
});
