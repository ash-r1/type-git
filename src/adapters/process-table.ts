/**
 * Process table reader for the Node and Bun adapters (see `internal/process-tree.ts`).
 *
 * Linux: `/proc/<pid>/stat`. Other POSIX systems: `/bin/ps` by its absolute path, so that `PATH`
 * cannot choose the program. Windows: none, so the adapters signal only Git there.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import process from 'node:process';
import {
  PROCESS_TABLE_TIMEOUT_MS,
  type ProcessEntry,
  PS_TABLE_ARGS,
  parseProcStat,
  parsePsTable,
} from '../internal/process-tree.js';

/** A `/proc` entry name that is a process id. */
const PID_NAME = /^[1-9][0-9]*$/;

function readProcTable(): ProcessEntry[] {
  const entries: ProcessEntry[] = [];
  for (const name of readdirSync('/proc')) {
    if (!PID_NAME.test(name)) {
      continue;
    }
    let text: string;
    try {
      text = readFileSync(`/proc/${name}/stat`, 'utf8');
    } catch {
      // The process exited after the directory was listed.
      continue;
    }
    const entry = parseProcStat(text);
    if (entry !== undefined) {
      entries.push(entry);
    }
  }
  return entries;
}

/** Read the process table, or return undefined on Windows. Throws when the read fails. */
export function readProcessTable(): ProcessEntry[] | undefined {
  if (process.platform === 'win32') {
    return undefined;
  }
  if (process.platform === 'linux') {
    return readProcTable();
  }
  const output = execFileSync('/bin/ps', PS_TABLE_ARGS, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    timeout: PROCESS_TABLE_TIMEOUT_MS,
    // Every command line is listed: the default 1 MiB can be too small on a busy machine, and an
    // overflow would leave only Git signalled.
    maxBuffer: 64 * 1024 * 1024,
    // execFileSync waits for the killed ps to exit; SIGTERM could be ignored, SIGKILL cannot (a ps
    // blocked in the kernel still finishes its system call first).
    killSignal: 'SIGKILL',
    windowsHide: true,
  });
  return parsePsTable(output);
}

/**
 * The command line of a listed process: the one the table holds (`ps`), or on Linux the one in
 * `/proc/<pid>/cmdline`, read only for the few descendants that are looked at. Undefined when it
 * cannot be read.
 */
export function readArgv(entry: ProcessEntry): readonly string[] | undefined {
  if (entry.argv !== undefined || process.platform !== 'linux') {
    return entry.argv;
  }
  const text = readFileSync(`/proc/${entry.pid}/cmdline`, 'utf8');
  const argv = text.split('\0');
  if (argv.at(-1) === '') {
    argv.pop();
  }
  return argv;
}
