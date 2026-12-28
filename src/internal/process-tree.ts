/**
 * The processes a stopped Git command leaves behind, and how to find them.
 *
 * Git does not stop every process it starts when it receives a signal. A remote helper such as
 * `git remote-http` is started without Git's clean-on-exit flag (see `get_helper()` in Git's
 * `transport-helper.c`), so after `git clone`, `fetch` or `push` is stopped, the helper is
 * reparented and keeps its connection open, without a deadline when the server does not answer.
 * A terminal's Ctrl-C does not have this problem: the terminal signals the whole foreground
 * process group, which holds Git and the processes it started.
 *
 * The adapters do the same for the one command they stop: right before they signal Git, they read
 * the process table, and then send the same signal to Git's descendants that are still in Git's
 * process group. A descendant that left the group (one that called `setsid()`, as the `ssh`
 * ControlPersist background process does) is not signalled, nor are its own descendants, since a
 * Ctrl-C would not reach them either. A background process that stays in the group and is still a
 * descendant at that moment is signalled, as it would be by a Ctrl-C.
 *
 * This module only parses and selects; the adapters read the table with their runtime's API.
 */

/**
 * How long reading the table with `ps` may take. Past it, the adapter gives up and signals only
 * the child, so that a `ps` that hangs delays an abort by at most this long.
 */
export const PROCESS_TABLE_TIMEOUT_MS = 1000;

/** One row of the process table. */
export type ProcessEntry = {
  readonly pid: number;
  readonly ppid: number;
  readonly pgid: number;
};

/** Reads the whole process table, or returns undefined when it cannot. */
export type ProcessTableReader = () => readonly ProcessEntry[] | undefined;

/** Whitespace between the columns of `ps` output. */
const COLUMN_GAP = /\s+/;

function isPid(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

/**
 * Parse the contents of a Linux `/proc/<pid>/stat` file: `pid (comm) state ppid pgrp ...`. The
 * command name can contain spaces and parentheses, so the fields are read after its last `)`.
 */
export function parseProcStat(text: string): ProcessEntry | undefined {
  const open = text.indexOf(' (');
  const close = text.lastIndexOf(')');
  if (open <= 0 || close < open) {
    return undefined;
  }
  const pid = Number(text.slice(0, open));
  const fields = text.slice(close + 2).split(' ');
  const ppid = Number(fields[1]);
  const pgid = Number(fields[2]);
  // ppid is 0 for the init process and for processes started by the kernel.
  if (!(isPid(pid) && isPid(pgid) && Number.isSafeInteger(ppid) && ppid >= 0)) {
    return undefined;
  }
  return { pid, ppid, pgid };
}

/** Parse `ps -A -o pid= -o ppid= -o pgid=` output: three numbers per line. */
export function parsePsTable(text: string): ProcessEntry[] {
  const entries: ProcessEntry[] = [];
  for (const line of text.split('\n')) {
    const fields = line.trim().split(COLUMN_GAP);
    if (fields.length !== 3) {
      continue;
    }
    const [pid, ppid, pgid] = fields.map(Number) as [number, number, number];
    if (isPid(pid) && isPid(pgid) && Number.isSafeInteger(ppid) && ppid >= 0) {
      entries.push({ pid, ppid, pgid });
    }
  }
  return entries;
}

/**
 * The descendants of `rootPid` that are in its process group, parents before children. Empty when
 * `rootPid` is not in the table or is not a child of `parentPid` (the calling process): a process
 * that has exited may have had its pid reused by an unrelated one.
 */
export function groupDescendants(
  rootPid: number,
  parentPid: number,
  table: readonly ProcessEntry[],
): number[] {
  const root = table.find((entry) => entry.pid === rootPid);
  if (root === undefined || root.ppid !== parentPid) {
    return [];
  }
  const children = new Map<number, ProcessEntry[]>();
  for (const entry of table) {
    const siblings = children.get(entry.ppid);
    if (siblings === undefined) {
      children.set(entry.ppid, [entry]);
    } else {
      siblings.push(entry);
    }
  }
  const found: number[] = [];
  const seen = new Set<number>([rootPid, parentPid]);
  const queue = [rootPid];
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    for (const child of children.get(next) ?? []) {
      // A process that left the group, and everything below it, is not Git's to stop.
      // An incoherent snapshot must not lead back to the caller or to init.
      if (child.pgid !== root.pgid || seen.has(child.pid) || child.pid <= 1) {
        continue;
      }
      seen.add(child.pid);
      found.push(child.pid);
      queue.push(child.pid);
    }
  }
  return found;
}

/**
 * Signal a running child and its descendants in its process group.
 *
 * The table is read before the child is signalled, while the descendants are still its
 * descendants (once Git exits they are reparented). `running` must say whether the child has not
 * yet been reaped, so that a reused pid is never looked up. A failure to read the table, or to
 * signal a descendant that has exited meanwhile, leaves only the child signalled.
 */
export function signalWithGroupDescendants(options: {
  pid: number | undefined;
  running: boolean;
  parentPid: number;
  readTable: ProcessTableReader;
  signalChild: () => void;
  signalPid: (pid: number) => void;
}): void {
  let descendants: number[] = [];
  if (options.running && options.pid !== undefined) {
    try {
      const table = options.readTable();
      if (table !== undefined) {
        descendants = groupDescendants(options.pid, options.parentPid, table);
      }
    } catch {
      // Keep the previous behavior: only the child is signalled.
    }
  }
  options.signalChild();
  for (const pid of descendants) {
    try {
      options.signalPid(pid);
    } catch {
      // It exited after the table was read.
    }
  }
}
