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
  const output = execFileSync('/bin/ps', ['-A', '-o', 'pid=', '-o', 'ppid=', '-o', 'pgid='], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    timeout: PROCESS_TABLE_TIMEOUT_MS,
    // execFileSync waits for the killed ps to exit; SIGTERM could be ignored, SIGKILL cannot (a ps
    // blocked in the kernel still finishes its system call first).
    killSignal: 'SIGKILL',
    windowsHide: true,
  });
  return parsePsTable(output);
}
