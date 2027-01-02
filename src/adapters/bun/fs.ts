/**
 * Bun FsAdapter implementation
 *
 * Uses Bun's native file APIs for optimal performance.
 */

import { access, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FsAdapter, TailHandle, TailOptions } from '../../core/adapters.js';
import {
  createTailPolling,
  type FilePollingAdapter,
  runTailPolling,
} from '../../internal/file-polling.js';

/**
 * The part of Bun's global API this adapter uses. Declared here, like the Deno adapter's `Deno`,
 * so that the Bun globals (`@types/bun`) stay out of the type check of the other sources.
 * `test/bun/bun-globals.ts` checks that Bun's own declarations satisfy it.
 */
export type BunFsGlobal = {
  file(path: string): {
    readonly size: number;
    slice: (start: number, end: number) => { text(): Promise<string> };
    text(): Promise<string>;
  };
  write(path: string, data: string): Promise<number>;
  sleep(ms: number): Promise<void>;
};
declare const Bun: BunFsGlobal;

export class BunFsAdapter implements FsAdapter {
  /** Private directories created by createTempFile, keyed by the returned file path. */
  private readonly tempFileDirs = new Map<string, string>();

  public async createTempFile(prefix: string = 'type-git-'): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), prefix));
    const filePath = join(dir, 'temp');
    this.tempFileDirs.set(filePath, dir);
    // Create empty file
    await Bun.write(filePath, '');
    return filePath;
  }

  public async createTempDirectory(prefix: string = 'type-git-'): Promise<string> {
    return await mkdtemp(join(tmpdir(), prefix));
  }

  public async tail(options: TailOptions): Promise<void> {
    const { filePath, signal, onLine, pollInterval = 100 } = options;

    const adapter: FilePollingAdapter = {
      readChunk: async (position: number) => {
        try {
          const file = Bun.file(filePath);
          const size = file.size;
          if (size <= position) {
            return null;
          }
          const slice = file.slice(position, size);
          const text = await slice.text();
          return { data: text, newPosition: size };
        } catch {
          return null;
        }
      },
      sleep: (ms: number) => Bun.sleep(ms),
    };

    await runTailPolling({ adapter, signal, pollInterval, onLine });
  }

  public async deleteFile(filePath: string): Promise<void> {
    const tempDir = this.tempFileDirs.get(filePath);
    if (tempDir !== undefined) {
      // Remove the private directory created by createTempFile together with its file.
      await rm(tempDir, { force: true, recursive: true });
      this.tempFileDirs.delete(filePath);
      return;
    }
    await rm(filePath, { force: true });
  }

  public async deleteDirectory(dirPath: string): Promise<void> {
    await rm(dirPath, { force: true, recursive: true });
  }

  public async readDirectory(dirPath: string): Promise<string[]> {
    try {
      return await readdir(dirPath);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT' || code === 'ENOTDIR') {
        return [];
      }
      throw error;
    }
  }

  public async isDirectory(path: string): Promise<boolean> {
    try {
      return (await stat(path)).isDirectory();
    } catch {
      return false;
    }
  }

  public async exists(filePath: string): Promise<boolean> {
    // Bun.file(path).exists() is false for a directory; directories must count, as in Node.
    try {
      await access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  public async readFile(filePath: string): Promise<string> {
    const file = Bun.file(filePath);
    return await file.text();
  }

  public async writeFile(filePath: string, contents: string): Promise<void> {
    await Bun.write(filePath, contents);
  }

  public tailStreaming(
    filePath: string,
    options?: { signal?: AbortSignal; pollInterval?: number },
  ): TailHandle {
    const { signal, pollInterval = 100 } = options ?? {};

    const adapter: FilePollingAdapter = {
      readChunk: async (position: number) => {
        try {
          const file = Bun.file(filePath);
          const size = file.size;
          if (size <= position) {
            return null;
          }
          const slice = file.slice(position, size);
          const text = await slice.text();
          return { data: text, newPosition: size };
        } catch {
          return null;
        }
      },
      sleep: (ms: number) => Bun.sleep(ms),
    };

    return createTailPolling({ adapter, signal, pollInterval });
  }
}
