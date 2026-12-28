/**
 * Text output longer than a JavaScript string can hold. The limit is lowered here, so the test
 * does not need half a gigabyte of output.
 */

import { execFileSync } from 'node:child_process';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { GitError } from '../../core/types.js';

vi.mock('node:buffer', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:buffer')>();
  return { ...original, constants: { ...original.constants, MAX_STRING_LENGTH: 1000 } };
});

const { NodeExecAdapter } = await import('./exec.js');
const { createContext } = await import('./index.js');
const { raw } = await import('../../index.js');

const [major = 0, minor = 0]: number[] = (
  /(\d+)\.(\d+)/.exec(execFileSync('git', ['--version'], { encoding: 'utf8' })) ?? []
)
  .slice(1)
  .map(Number);
const atLeast = (wantMajor: number, wantMinor: number): boolean =>
  major > wantMajor || (major === wantMajor && minor >= wantMinor);

// Writes 100 bytes at a time and keeps going until it is stopped.
const endless = [
  process.execPath,
  '-e',
  "const line = 'x'.repeat(99) + '\\n'; const write = () => { while (process.stdout.write(line)); process.stdout.once('drain', write); }; write();",
];

describe('NodeExecAdapter text output limit', () => {
  const adapter = new NodeExecAdapter();

  it('spawn stops the process and rejects with OutputTooLarge', async () => {
    const error = await adapter.spawn({ argv: endless }).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).kind).toBe('OutputTooLarge');
    expect((error as GitError).message).toContain('more than 1000 characters');
  });

  it('spawnStreaming streams every line and rejects only wait()', async () => {
    const handle = adapter.spawnStreaming({
      argv: [
        process.execPath,
        '-e',
        "for (let i = 0; i < 50; i++) process.stdout.write('x'.repeat(99) + '\\n');",
      ],
    });
    const lines: string[] = [];
    for await (const line of handle.stdout) {
      lines.push(line);
    }
    expect(lines).toEqual(Array.from({ length: 50 }, () => 'x'.repeat(99)));
    const error = await handle.wait().then(
      () => undefined,
      (e: unknown) => e,
    );
    expect((error as GitError).kind).toBe('OutputTooLarge');
  });

  it('keeps output up to the limit', async () => {
    const result = await adapter.spawn({
      argv: [process.execPath, '-e', "process.stdout.write('y'.repeat(1000))"],
    });
    expect(result.stdout).toBe('y'.repeat(1000));
  });

  it('does not limit bytes output', async () => {
    const result = await adapter.spawnBytes({
      argv: [process.execPath, '-e', "process.stdout.write('z'.repeat(5000))"],
    });
    expect(result.stdout.byteLength).toBe(5000);
  });

  it('names the command in the error raw() rejects with', async () => {
    const error = await raw(createContext(), ['help', '-a']).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).kind).toBe('OutputTooLarge');
    expect((error as GitError).context.argv).toContain('help');
  });

  // A remote helper that lists many refs and then keeps running: Git prints the refs and waits
  // for it. Enough refs to fill Git's stdio buffer, which holds 16 KiB or more on macOS. Git does
  // not stop the helper itself, so the adapter must signal it with Git. Git before 2.32 waits for
  // the helper before it prints the refs, so the output limit is never reached there.
  it.skipIf(process.platform === 'win32' || !atLeast(2, 32))(
    'stops the remote helper of a command it stops',
    async () => {
      const dir = await mkdtemp(join(tmpdir(), 'type-git-output-limit-'));
      try {
        const pidFile = join(dir, 'helper.pid');
        const helper = join(dir, 'git-remote-many');
        await writeFile(
          helper,
          [
            '#!/bin/sh',
            'echo $$ > "$HELPER_PID_FILE"',
            'while read line; do',
            '  case "$line" in',
            "    capabilities) printf 'list\\n\\n' ;;",
            '    list*) i=0; while [ $i -lt 2000 ]; do',
            "      printf '%040d refs/heads/b%d\\n' 1 $i; i=$((i+1)); done; printf '\\n' ;;",
            '  esac',
            'done',
            // exec: no grandchild that the process table read before it started could miss.
            'exec sleep 1000',
            '',
          ].join('\n'),
        );
        await chmod(helper, 0o755);
        const ctx = createContext({
          env: { PATH: `${dir}${delimiter}${process.env.PATH ?? ''}`, HELPER_PID_FILE: pidFile },
        });
        const error = await raw(ctx, ['ls-remote', 'many::x']).then(
          () => undefined,
          (e: unknown) => e,
        );
        expect((error as GitError).kind).toBe('OutputTooLarge');
        const pid = (await readFile(pidFile, 'utf8')).trim();
        const alive = (): boolean => {
          try {
            // A zombie (Z) has exited; this container's init may not reap it.
            return !execFileSync('ps', ['-o', 'stat=', '-p', pid], { encoding: 'utf8' })
              .trim()
              .startsWith('Z');
          } catch {
            return false;
          }
        };
        const deadline = Date.now() + 3000;
        while (alive() && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
        expect(alive()).toBe(false);
      } finally {
        try {
          process.kill(Number((await readFile(join(dir, 'helper.pid'), 'utf8')).trim()), 'SIGKILL');
        } catch {
          // Stopped already, or never started.
        }
        await rm(dir, { recursive: true, force: true });
      }
    },
  );
});
