/**
 * Text output longer than a JavaScript string can hold. The limit is lowered here, so the test
 * does not need half a gigabyte of output.
 */

import { describe, expect, it, vi } from 'vitest';
import { GitError } from '../../core/types.js';

vi.mock('node:buffer', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:buffer')>();
  return { ...original, constants: { ...original.constants, MAX_STRING_LENGTH: 1000 } };
});

const { NodeExecAdapter } = await import('./exec.js');
const { createContext } = await import('./index.js');
const { raw } = await import('../../index.js');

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
});
