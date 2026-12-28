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
 * Git's own background processes are the exception (see {@link isGitBackgroundProcess}): Git starts
 * them to outlive the command, but before Git 2.55 `git fsmonitor--daemon` stayed in Git's group,
 * and `git credential-cache--daemon` still does. They are not signalled, nor are their descendants.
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
  /** The command line split on whitespace, when the table has it (`ps -o args`). */
  readonly argv?: readonly string[];
};

/** Reads the command line of a listed process, or returns undefined when it cannot. */
export type ArgvReader = (entry: ProcessEntry) => readonly string[] | undefined;

/** The Git commands that run in the background, meant to outlive the command that started them. */
const BACKGROUND_COMMANDS: ReadonlySet<string> = new Set([
  'fsmonitor--daemon',
  'credential-cache--daemon',
]);

/**
 * Whether a command line is one of Git's background processes, which the adapters leave running:
 * `git fsmonitor--daemon` and `git credential-cache--daemon` (also in their dashed forms, such as
 * `git-credential-cache--daemon`), and, when `windows` is true, `git maintenance run --detach`,
 * which Git for Windows cannot detach and so runs under Git (on POSIX it starts a new session
 * after its foreground tasks). The program must be named `git` or `git-<command>` (with `.exe` on
 * Windows); anything else, including an unreadable command line, is not.
 */
export function isGitBackgroundProcess(argv: readonly string[], windows: boolean): boolean {
  const program = argv[0];
  if (program === undefined) {
    return false;
  }
  let name = program.slice(Math.max(program.lastIndexOf('/'), program.lastIndexOf('\\')) + 1);
  if (windows) {
    name = name.toLowerCase();
    if (name.endsWith('.exe')) {
      name = name.slice(0, -4);
    }
  }
  let command: string | undefined;
  let rest: readonly string[];
  if (name === 'git') {
    command = argv[1];
    rest = argv.slice(2);
  } else if (name.startsWith('git-')) {
    command = name.slice(4);
    rest = argv.slice(1);
  } else {
    return false;
  }
  if (command === undefined) {
    return false;
  }
  if (BACKGROUND_COMMANDS.has(command)) {
    return true;
  }
  return windows && command === 'maintenance' && rest[0] === 'run' && rest.includes('--detach');
}

/** The arguments of `/bin/ps` that list the table {@link parsePsTable} reads. */
export const PS_TABLE_ARGS: readonly string[] = [
  '-A',
  '-o',
  'pid=',
  '-o',
  'ppid=',
  '-o',
  'pgid=',
  '-o',
  'args=',
];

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

/**
 * Parse `ps -A -o pid= -o ppid= -o pgid= -o args=` output: three numbers per line, then the
 * command line, which is split on whitespace (so a program path with spaces is split too; see
 * {@link groupDescendants}). A line without the command line is read too.
 */
export function parsePsTable(text: string): ProcessEntry[] {
  const entries: ProcessEntry[] = [];
  for (const line of text.split('\n')) {
    const fields = line.trim().split(COLUMN_GAP);
    if (fields.length < 3) {
      continue;
    }
    const [pid, ppid, pgid] = fields.slice(0, 3).map(Number) as [number, number, number];
    if (isPid(pid) && isPid(pgid) && Number.isSafeInteger(ppid) && ppid >= 0) {
      entries.push(
        fields.length > 3 ? { pid, ppid, pgid, argv: fields.slice(3) } : { pid, ppid, pgid },
      );
    }
  }
  return entries;
}

/** The command line the table holds for an entry. */
function listedArgv(entry: ProcessEntry): readonly string[] | undefined {
  return entry.argv;
}

/**
 * Whether a listed process is one of Git's background processes; false when unreadable. `ps`
 * splits a program path with spaces (such as one under a macOS application bundle), so each
 * leading run of words, joined by a space, is tried as the program.
 */
function isListedBackground(entry: ProcessEntry, argvOf: ArgvReader): boolean {
  try {
    const argv = argvOf(entry);
    if (argv === undefined) {
      return false;
    }
    for (let words = 1; words <= argv.length; words += 1) {
      const program = argv.slice(0, words).join(' ');
      if (isGitBackgroundProcess([program, ...argv.slice(words)], false)) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * The descendants of `rootPid` that are in its process group, parents before children, leaving out
 * Git's background processes (by the command line `argvOf` reads) and their descendants. Empty
 * when `rootPid` is not in the table or is not a child of `parentPid` (the calling process): a
 * process that has exited may have had its pid reused by an unrelated one.
 */
export function groupDescendants(
  rootPid: number,
  parentPid: number,
  table: readonly ProcessEntry[],
  argvOf: ArgvReader = listedArgv,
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
      // Git's background processes are meant to outlive the command.
      if (isListedBackground(child, argvOf)) {
        continue;
      }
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
  /** Reads a command line the table does not hold (Linux `/proc/<pid>/cmdline`). */
  argvOf?: ArgvReader;
  signalChild: () => void;
  signalPid: (pid: number) => void;
}): void {
  let descendants: number[] = [];
  if (options.running && options.pid !== undefined) {
    try {
      const table = options.readTable();
      if (table !== undefined) {
        descendants = groupDescendants(options.pid, options.parentPid, table, options.argvOf);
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
